import Foundation

public enum BuildingKind: String, Codable, CaseIterable {
    case cottage
    case workshop, warehouse, designOffice, cinema, recordShop, bookstore, postOffice, photoStudio, generalStore

    /// Generator kind it is drawn as (JS/pixelgen.js KINDS has six); shops without their own art yet borrow the closest.
    public var art: String {
        switch self {
        case .cottage: return "cottage"
        case .photoStudio, .cinema: return "photo"
        case .bookstore, .postOffice: return "book"
        case .warehouse, .generalStore: return "store"
        case .workshop: return "smithy"
        case .designOffice, .recordShop: return "clock"
        }
    }

    public var displayName: String {
        switch self {
        case .cottage: return "굴뚝집"
        case .workshop: return "조립 공방"
        case .warehouse: return "물류창고"
        case .designOffice: return "설계 사무소"
        case .cinema: return "영화관"
        case .recordShop: return "음반점"
        case .bookstore: return "서점"
        case .postOffice: return "우체국"
        case .photoStudio: return "사진관"
        case .generalStore: return "잡화점"
        }
    }
}

public enum Tier: Int, Codable, Comparable, CaseIterable {
    case s, m, l

    public static func < (a: Tier, b: Tier) -> Bool { a.rawValue < b.rawValue }

    public var label: String { ["S", "M", "L"][rawValue] }
}
