import Foundation

public enum CaptureTag: String, Codable, CaseIterable, Sendable {
    case buildError, tutorial, schedule, inventory, expenses, palette

    public var displayName: String {
        switch self {
        case .buildError: return say("수리 공방")
        case .tutorial: return say("기술 서고")
        case .schedule: return say("약속 우체국")
        case .inventory: return say("하역장")
        case .expenses: return say("회계소")
        case .palette: return say("색유리 공방")
        }
    }

    // Keep these three designs out of towns until independently verified.
    static let enableUnverifiedBuildings = false

    func routesToBuilding(includeUnverified: Bool = enableUnverifiedBuildings) -> Bool {
        switch self {
        case .buildError, .inventory, .expenses: return true
        case .tutorial, .schedule, .palette: return includeUnverified
        }
    }

    /// A keyword hit gives one vote, capped at two. Competing
    /// content (e.g. source code or metrics) can veto a weak match.
    private static let patterns: [ContentCategory: [(CaptureTag?, String)]] = [
        .code: [
            (.buildError, #"\.\w+(:\s*\d+){1,2}:\s*(fatal )?error:|\b(fatalerror|build failed|exit code [1-9][0-9]*)\b|컴파일 오류|빌드 실패"#),
            (.tutorial, #"how to|tutorial|code example|sample below|코드 예제|튜토리얼"#),
            (nil, #"\b(import foundation|struct|mutating func|guard)\b"#)
        ],
        .table: [
            (.inventory, #"\b(sku|stock|reorder|inventory)\b|재고|상품 코드"#),
            (.expenses, #"\b(invoice|budget|expenses|tax|costs?)\b|예산|지출|청구서|비용"#),
            (nil, #"\b(views|metrics|segment|active)\b|조회|지표"#)
        ],
        .chat: [
            (.schedule, #"can we meet|calendar invite|same meeting room|시간 확인|회의할까요|캘린더 초대"#),
            (nil, #"review the|approve when|leave comments|검토하고 승인|변경 사항 확인"#),
            (nil, #"\bcafe\b|lemon cake|sounds lovely|카페|레몬 케이크"#)
        ],
        .design: [
            (.palette, #"colou?r studies|#[a-f0-9]{6}\b|색상 견본"#),
            (nil, #"\b(explore|discover)\b"#)
        ]
    ]

    static func supports(_ category: ContentCategory) -> Bool {
        patterns[category]?.contains { $0.0?.routesToBuilding() == true } ?? false
    }

    static func recognize(_ text: String, in category: ContentCategory) -> CaptureTag? {
        guard let rules = patterns[category] else { return nil }
        let range = NSRange(text.startIndex..., in: text)
        var best: CaptureTag?
        var high = 0
        for (tag, pattern) in rules {
            let regex = try! NSRegularExpression(pattern: pattern, options: .caseInsensitive)
            let hits = min(2, regex.numberOfMatches(in: text, range: range))
            if hits > high {
                high = hits
                best = tag
            } else if hits == high {
                best = nil
            }
        }
        return best
    }
}
