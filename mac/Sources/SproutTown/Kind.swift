/// The houses the drawing engine knows (KINDS in JS/pixelgen.js).
public enum BuildingKind: String {
    case cottage, smithy, book, store, clock, photo
}

public enum Tier: Int {
    case s, m, l

    public var label: String { ["S", "M", "L"][rawValue] }
}
