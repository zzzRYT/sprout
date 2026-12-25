/// How the town is drawn. It is never saved with the town, so every choice here can be taken back at any time.
public struct Scenery: Equatable {
    public enum Art: String, CaseIterable {
        /// Houses of many forms, all drawn at one pixel size (JS/house.js).
        case village
        /// The houses as they were drawn up to 0.6.
        case classic

        public var displayName: String { self == .village ? "새 그림" : "이전 그림" }
    }

    public var art: Art

    public init(art: Art = .village) {
        self.art = art
    }
}
