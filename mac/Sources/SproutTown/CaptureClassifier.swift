import Foundation
import Vision

/// Called on the capture analysis queue. Only the fixed synthetic examples are archived.
public enum CaptureClassifier {
    public static let minimumScoreGap = 0.10

    /// Keep the two examples of one category from competing with one another.
    static func category(distances: [ContentCategory: [Double]]) -> ContentCategory? {
        var logits = [ContentCategory: Double]()
        for category in ContentCategory.allCases {
            guard let nearest = distances[category]?.min(), nearest.isFinite else { return nil }
            logits[category] = -7 * nearest
        }
        let peak = logits.values.max()!
        let weights = logits.mapValues { exp($0 - peak) }
        let total = weights.values.reduce(0, +)
        let ranked = weights.sorted { $0.value > $1.value }
        return decide(ranked[0].key, first: ranked[0].value / total, second: ranked[1].value / total)
    }

    static func decide(_ top: ContentCategory, first: Double, second: Double) -> ContentCategory? {
        first - second >= minimumScoreGap ? top : nil
    }

    @available(macOS 14, *)
    static let examples: [String: [VNFeaturePrintObservation]] = {
        guard let url = Bundle.module.url(forResource: "SyntheticPrints", withExtension: "archive"),
              let data = try? Data(contentsOf: url),
              let archive = try? NSKeyedUnarchiver.unarchivedObject(
                ofClasses: [NSDictionary.self, NSArray.self, NSString.self, VNFeaturePrintObservation.self], from: data
              ) as? [String: [VNFeaturePrintObservation]] else { return [:] }
        return archive
    }()

    @available(macOS 14, *)
    public static func category(of image: CGImage) throws -> ContentCategory? {
        let request = VNGenerateImageFeaturePrintRequest()
        request.revision = VNGenerateImageFeaturePrintRequestRevision2
        request.imageCropAndScaleOption = .scaleFill
        try VNImageRequestHandler(cgImage: image).perform([request])
        guard let observation = request.results?.first else { return nil }
        var distances = [ContentCategory: [Double]]()
        for category in ContentCategory.allCases {
            guard let refs = examples[category.rawValue], refs.count == 2 else { return nil }
            distances[category] = try refs.map { reference in
                var distance: Float = 0
                try observation.computeDistance(&distance, to: reference)
                return Double(distance)
            }
        }
        return category(distances: distances)
    }
}
