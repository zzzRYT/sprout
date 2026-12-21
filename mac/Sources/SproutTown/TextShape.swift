import Foundation

/// One recognised line of text: where it sits in the picture (0...1 from the top-left corner) and what it says.
/// The text only lives in memory while its shape is judged.
public struct TextLine {
    public let text: String
    public let x, y, width, height: Double

    public init(_ text: String, x: Double, y: Double, width: Double, height: Double) {
        self.text = text
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

/// What the writing in a capture looks like. Used by the rule-based classifier.
public enum TextShape: String, Codable, CaseIterable, Sendable {
    case code, prose, table, chat
    /// Hardly any text over a varied picture: a photo, a video, a drawing.
    case visual
    /// Hardly any text over a flat surface.
    case blank
    case other

    public struct Pixels {
        /// Share of horizontal neighbours that are (nearly) the same colour.
        public let flat: Double
        /// How many of the 512 colour bins it takes to cover 90% of the picture.
        public let bins90: Int

        public init(flat: Double, bins90: Int) {
            self.flat = flat
            self.bins90 = bins90
        }

        /// From an RGBA8 picture scaled to about 640 pixels wide.
        public init(rgba: [UInt8], width: Int) {
            let count = rgba.count / 4
            guard width > 1, count >= width else {
                self.init(flat: 1, bins90: 1)
                return
            }
            var same = 0, pairs = 0, bins = [Int: Int]()
            for i in 0..<count {
                let p = i * 4
                bins[Int(rgba[p]) / 32 * 64 + Int(rgba[p + 1]) / 32 * 8 + Int(rgba[p + 2]) / 32, default: 0] += 1
                guard i % width < width - 1 else { continue }
                pairs += 1
                let difference = abs(Int(rgba[p]) - Int(rgba[p + 4])) + abs(Int(rgba[p + 1]) - Int(rgba[p + 5])) + abs(Int(rgba[p + 2]) - Int(rgba[p + 6]))
                if difference <= 6 { same += 1 }
            }
            var covered = 0, needed = 0
            for n in bins.values.sorted(by: >) where covered * 10 < count * 9 {
                covered += n
                needed += 1
            }
            self.init(flat: Double(same) / Double(pairs), bins90: needed)
        }
    }

    // The patterns and thresholds are those of the capture-signal study, unchanged. They were tuned on a small
    // sample, so they point in the right direction rather than measure.
    private static func pattern(_ text: String) -> NSRegularExpression { try! NSRegularExpression(pattern: text) }
    private static let keyword = pattern(#"^\s*(import|from|let|var|const|func|def|class|struct|enum|return|public|private|static|export|async|await|if|for|while|guard|else|switch|case|try|catch|throw|assert|with|package|using|#include|fn|impl|type|interface|void|int)\b(?!\s*$)"#)
    private static let mark = pattern(#"=>|->|==|!=|\|\||&&|::|\+=|\(\)|\{\s*$|\}\s*$|;\s*$|\)\s*\{|^\s*[\}\)\]]|</?\w+>|^\s*\"[\w@/.-]+\"\s*:|\w+\.\w+\(|^\s*(//|#\s|/\*)|\$\{|\w\s=\s\S|^\s*[\$❯%]\s|\w\(\S[^)]*\)|\[\w*\]|\w+_\w+\(|[~.]?/[\w.-]+/[\w./-]+"#)
    private static let tech = pattern(#"\b[\w.-]+(/[\w.-]+){2,}|\b[\w-]+\.(ts|tsx|js|jsx|py|swift|json|md|yml|yaml|toml|c|h|cpp|rs|go|rb|java|kt|sh|css|html|csv|lock|log|txt)\b|\b[0-9a-f]{7,40}\b(?<![0-9]{7})|\bv?\d+\.\d+\.\d+\b|(?<!\w)--?[a-z][\w-]+|\b[A-Z][A-Z0-9]+_[A-Z0-9_]+\b|\b\w+=\S+|\b\d+(ms|kb|mb|gb|px)\b|[drwx-]{9,10}"#)
    private static let number = pattern(#"^[-+₩$€(]?\d[\d,.:%/)-]*$"#)
    private static let time = pattern(#"(오전|오후)\s?\d{1,2}:\d{2}|\b\d{1,2}:\d{2}(:\d{2})?\s?(AM|PM|am|pm)?\b"#)
    private static let word = pattern(#"[A-Za-z]{2,}|[가-힣]{2,}"#)

    /// Decides from the layout and character mix of the lines alone. Deterministic: the same lines always give the same shape.
    public static func classify(_ lines: [TextLine], pixels: Pixels) -> TextShape {
        func matches(_ regex: NSRegularExpression, _ text: String) -> Int {
            regex.numberOfMatches(in: text, range: NSRange(text.startIndex..., in: text))
        }
        func size(_ text: String) -> Int { text.filter { !$0.isWhitespace }.count }
        func ratio(_ part: Int, _ whole: Int) -> Double { whole > 0 ? Double(part) / Double(whole) : 0 }

        var chars = 0, codey = 0, strong = 0, wordy = 0, long = 0
        var techLines = 0, ends = 0, times = 0, tokens = 0, numbers = 0
        var digit = 0, symbol = 0, hangul = 0, latin = 0
        for line in lines {
            let text = line.text, n = size(text)
            chars += n
            let isKeyword = matches(keyword, text) > 0, marks = matches(mark, text), isTech = matches(tech, text) > 0
            if isKeyword || marks > 0 || isTech { codey += n }
            if marks >= 2 || (isKeyword && marks > 0) { strong += n }
            if isTech { techLines += 1 }
            if matches(word, text) >= 3 { wordy += n }
            times += matches(time, text)
            for token in text.split(whereSeparator: \.isWhitespace) {
                tokens += 1
                if matches(number, String(token)) > 0 { numbers += 1 }
            }
            var lineHangul = 0, lineLatin = 0
            for scalar in text.unicodeScalars where !scalar.properties.isWhitespace {
                switch scalar {
                case "0"..."9": digit += 1
                case "가"..."힣": lineHangul += 1
                case "A"..."Z", "a"..."z": lineLatin += 1
                default: if !scalar.properties.isAlphabetic && scalar.properties.numericType == nil { symbol += 1 }
                }
            }
            hangul += lineHangul
            latin += lineLatin
            if n >= (lineHangul > lineLatin ? 24 : 45) { long += n }
            if let last = text.last(where: { !$0.isWhitespace }), ".?!,".contains(last) { ends += 1 }
        }
        let coverage = lines.reduce(0) { $0 + $1.width * $1.height }
        guard chars >= 25, coverage >= 0.006 else {
            return pixels.flat >= 0.985 && pixels.bins90 <= 2 ? .blank : .visual
        }

        // Boxes whose centres lie within half a line of each other form a row; a table repeats rows of three or more.
        let height = lines.map(\.height).sorted()[lines.count / 2]
        var rows = [[TextLine]]()
        for line in lines.sorted(by: { $0.y + $0.height / 2 < $1.y + $1.height / 2 }) {
            if let first = rows.last?.first, abs((line.y + line.height / 2) - (first.y + first.height / 2)) <= height / 2 {
                rows[rows.count - 1].append(line)
            } else {
                rows.append([line])
            }
        }
        let wide = rows.filter { $0.count >= 3 }, cells = wide.flatMap { $0 }
        let cellLength = cells.isEmpty ? 0 : cells.map { size($0.text) }.sorted()[cells.count / 2]
        let aligned = cells.filter { cell in
            cells.filter { abs($0.x - cell.x) <= 0.02 }.count >= 4
                || cells.filter { abs($0.x + $0.width - cell.x - cell.width) <= 0.02 }.count >= 4
        }.count

        let codeyC = ratio(codey, chars), strongC = ratio(strong, chars), wordyC = ratio(wordy, chars)
        let timeRate = ratio(times, lines.count), hangulC = ratio(hangul, chars)
        if wide.count >= 4, ratio(cells.count, lines.count) >= 0.6, ratio(aligned, cells.count) >= 0.6,
           ratio(numbers, tokens) >= 0.2 || ratio(digit, chars) >= 0.25, strongC < 0.15, codeyC < 0.35, cellLength <= 20 {
            return .table
        }
        if codeyC >= 0.35, strongC >= 0.10 || ratio(symbol, chars) >= 0.12 || ratio(techLines, lines.count) >= 0.2, hangulC < 0.3 {
            return .code
        }
        if times >= 3, timeRate >= 0.15, codeyC < 0.3, wide.count < 8 { return .chat }
        if times >= 2, timeRate >= 0.3, chars < 120 { return .chat }
        if hangulC + ratio(latin, chars) >= 0.75, codeyC < 0.3,
           ratio(long, chars) >= 0.45 || ratio(ends, lines.count) >= 0.2 || wordyC >= 0.6 {
            return .prose
        }
        if pixels.flat < 0.80, wordyC < 0.5 { return .visual }
        return .other
    }
}

public enum WindowShare {
    /// How much of `selection` each owner's windows show. `windows` come front to back, so a covered window gets
    /// nothing for the part under another. Whatever no window covers (the desktop) belongs to nobody.
    public static func shares<Owner: Hashable>(of selection: CGRect, in windows: [(owner: Owner, bounds: CGRect)], grid: Int = 24) -> [Owner: Double] {
        var hits = [Owner: Int]()
        for gy in 0..<grid {
            for gx in 0..<grid {
                let point = CGPoint(x: selection.minX + (Double(gx) + 0.5) / Double(grid) * selection.width,
                                    y: selection.minY + (Double(gy) + 0.5) / Double(grid) * selection.height)
                if let owner = windows.first(where: { $0.bounds.contains(point) })?.owner { hits[owner, default: 0] += 1 }
            }
        }
        return hits.mapValues { Double($0) / Double(grid * grid) }
    }
}
