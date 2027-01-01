import AppKit
import CoreText
import ImageIO
import SproutTown
import UniformTypeIdentifiers

enum Tool: String, CaseIterable, Identifiable {
    case arrow, rectangle, text, highlight, pixelate, crop

    var id: String { rawValue }

    var title: String {
        switch self {
        case .arrow: return say("화살표")
        case .rectangle: return say("사각형")
        case .text: return say("텍스트")
        case .highlight: return say("형광펜")
        case .pixelate: return say("모자이크")
        case .crop: return say("자르기")
        }
    }

    var symbol: String {
        switch self {
        case .arrow: return "arrow.up.right"
        case .rectangle: return "rectangle"
        case .text: return "textformat"
        case .highlight: return "highlighter"
        case .pixelate: return "square.grid.3x3.fill"
        case .crop: return "crop"
        }
    }
}

/// One mark on the picture, in image pixels measured from the top-left corner.
struct Mark: Equatable {
    enum Shape: Equatable {
        case arrow, rectangle, highlight, pixelate
        case text(String)
    }

    var shape: Shape
    var start: CGPoint
    var end: CGPoint
    var color: CGColor

    var rect: CGRect {
        CGRect(x: min(start.x, end.x), y: min(start.y, end.y), width: abs(end.x - start.x), height: abs(end.y - start.y))
    }
}

/// A capture and the marks drawn on it. `scale` is pixels per point of the display it came from.
struct Sketch {
    var image: CGImage
    var scale: CGFloat = 2
    var marks: [Mark] = []

    var pointSize: CGSize { CGSize(width: CGFloat(image.width) / scale, height: CGFloat(image.height) / scale) }

    /// Line widths and type follow the picture's size, so marks read the same on a small crop and a 5K screen.
    var unit: CGFloat { max(2, CGFloat(max(image.width, image.height)) / 420) }

    /// The picture with every mark burnt in, at pixel size. The canvas and all exports go through `draw`.
    func flattened() -> CGImage? {
        guard !marks.isEmpty else { return image }
        guard let ctx = CGContext(data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        ctx.translateBy(x: 0, y: CGFloat(image.height))
        ctx.scaleBy(x: 1, y: -1)
        for mark in marks { draw(mark, in: ctx) }
        return ctx.makeImage()
    }

    /// Flattens, then keeps `rect` (image pixels, top-left origin). nil when the rectangle misses the picture.
    func cropped(to rect: CGRect) -> Sketch? {
        let area = rect.integral.intersection(CGRect(x: 0, y: 0, width: image.width, height: image.height))
        guard area.width >= 2, area.height >= 2, let cut = flattened()?.cropping(to: area) else { return nil }
        return Sketch(image: cut, scale: scale)
    }

    /// Draws one mark into a context whose origin is the picture's top-left corner, one unit per image pixel.
    func draw(_ mark: Mark, in ctx: CGContext) {
        ctx.saveGState()
        defer { ctx.restoreGState() }
        let rect = mark.rect
        ctx.setStrokeColor(mark.color)
        ctx.setFillColor(mark.color)
        ctx.setLineWidth(unit * 1.5)
        ctx.setLineJoin(.round)
        ctx.setLineCap(.round)
        switch mark.shape {
        case .rectangle:
            ctx.stroke(rect)
        case .highlight:
            ctx.setBlendMode(.multiply)
            ctx.setFillColor(mark.color.copy(alpha: 0.45) ?? mark.color)
            ctx.fill(rect)
        case .arrow:
            let dx = mark.end.x - mark.start.x, dy = mark.end.y - mark.start.y, length = hypot(dx, dy)
            guard length > 0 else { return }
            let head = min(length, unit * 7), ux = dx / length, uy = dy / length
            let neck = CGPoint(x: mark.end.x - ux * head, y: mark.end.y - uy * head)
            ctx.move(to: mark.start)
            ctx.addLine(to: neck)
            ctx.strokePath()
            ctx.move(to: mark.end)
            ctx.addLine(to: CGPoint(x: neck.x - uy * head * 0.5, y: neck.y + ux * head * 0.5))
            ctx.addLine(to: CGPoint(x: neck.x + uy * head * 0.5, y: neck.y - ux * head * 0.5))
            ctx.fillPath()
        case .pixelate:
            // Always from the untouched capture, so a mosaic can't be undone by reading what lies under it.
            let area = rect.integral.intersection(CGRect(x: 0, y: 0, width: image.width, height: image.height))
            let block = max(8, unit * 5)
            guard area.width >= 1, area.height >= 1, let source = image.cropping(to: area),
                  let small = CGContext(data: nil, width: max(1, Int(area.width / block)), height: max(1, Int(area.height / block)),
                                        bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return }
            small.interpolationQuality = .medium
            small.draw(source, in: CGRect(x: 0, y: 0, width: small.width, height: small.height))
            guard let blocks = small.makeImage() else { return }
            ctx.interpolationQuality = .none
            ctx.drawUpright(blocks, in: area)
        case let .text(string):
            let font = CTFontCreateWithName("HelveticaNeue-Bold" as CFString, max(14, unit * 9), nil)
            let line = CTLineCreateWithAttributedString(NSAttributedString(string: string, attributes: [
                kCTFontAttributeName as NSAttributedString.Key: font,
                kCTForegroundColorAttributeName as NSAttributedString.Key: mark.color,
            ]))
            ctx.translateBy(x: mark.start.x, y: mark.start.y + CTFontGetAscent(font))
            ctx.scaleBy(x: 1, y: -1)
            ctx.textPosition = .zero
            CTLineDraw(line, ctx)
        }
    }
}

extension CGContext {
    /// Draws an image the right way up in a context whose y axis points down.
    func drawUpright(_ image: CGImage, in rect: CGRect) {
        saveGState()
        translateBy(x: rect.minX, y: rect.maxY)
        scaleBy(x: 1, y: -1)
        draw(image, in: CGRect(origin: .zero, size: rect.size))
        restoreGState()
    }
}

extension CGImage {
    var png: Data? {
        let data = NSMutableData()
        guard let target = CGImageDestinationCreateWithData(data, UTType.png.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(target, self, nil)
        return CGImageDestinationFinalize(target) ? data as Data : nil
    }

    static func load(_ url: URL) -> CGImage? {
        // ImageIO may defer decoding until after the temporary screenshot has been deleted.
        guard let data = try? Data(contentsOf: url),
              let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }

    /// A 32×32 RGBA8 thumbnail: all the town's colour analysis ever sees.
    var thumbnailRGBA: [UInt8] { rgba(width: 32, height: 32) }

    /// The picture scaled into RGBA8 rows, top row first.
    func rgba(width: Int, height: Int) -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        bytes.withUnsafeMutableBytes { buffer in
            let ctx = CGContext(data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
            ctx?.interpolationQuality = .medium
            ctx?.draw(self, in: CGRect(x: 0, y: 0, width: width, height: height))
        }
        return bytes
    }

    /// Twice the size, smoothed, for text recognition.
    var doubled: CGImage? {
        let ctx = CGContext(data: nil, width: width * 2, height: height * 2, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        ctx?.interpolationQuality = .high
        ctx?.draw(self, in: CGRect(x: 0, y: 0, width: width * 2, height: height * 2))
        return ctx?.makeImage()
    }
}
