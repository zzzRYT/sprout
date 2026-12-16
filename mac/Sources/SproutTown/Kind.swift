import Foundation
import UniformTypeIdentifiers

/// Acceptance cycle order for Mac (§3.1 step 2).
public enum Family: String, Codable, CaseIterable {
    case image, document, dev, audio, video, archive, install, other
}

public enum BuildingKind: String, Codable, CaseIterable {
    case cottage
    case workshop, warehouse, designOffice, cinema, recordShop, bookstore, postOffice, photoStudio, generalStore

    public var family: Family? {
        switch self {
        case .cottage: return nil
        case .workshop: return .install
        case .warehouse: return .archive
        case .designOffice: return .dev
        case .cinema: return .video
        case .recordShop: return .audio
        case .bookstore, .postOffice: return .document
        case .photoStudio: return .image
        case .generalStore: return .other
        }
    }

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

    /// Body height H in the 64px grammar (§3.2).
    public var bodyHeight: Int { [32, 40, 48][rawValue] }

    public var label: String { ["S", "M", "L"][rawValue] }

    /// Mac logical byte bands (§3.2).
    public init(bytes: Int64) {
        self = bytes < 10_000_000 ? .s : bytes < 1_000_000_000 ? .m : .l
    }
}

public enum Classifier {
    /// The extension table decides first, so `.ts` is code (not an MPEG transport stream) and `.css` is code
    /// (not plain text); extensions it doesn't list go by their concrete registered UTType (§2.2).
    public static func kind(contentType: UTType?, fileName: String) -> BuildingKind {
        let ext = (fileName as NSString).pathExtension.lowercased()
        if let kind = extensions.first(where: { $0.value.contains(ext) })?.key { return kind }
        if let type = contentType, !type.isDynamic, ![UTType.data, .item, .content].contains(type),
           let kind = kind(for: type) {
            return kind
        }
        return .generalStore
    }

    // Ordered from most specific so OOXML/EPUB (which conform to zip) and source code (which conforms
    // to plain text) land on their own shops.
    static func kind(for type: UTType) -> BuildingKind? {
        let installer = UTType("com.apple.installer-package-archive")
        if type.conforms(to: .diskImage) || installer.map(type.conforms(to:)) == true { return .workshop }
        if type.conforms(to: .movie) || type.conforms(to: .video) { return .cinema }
        if type.conforms(to: .audio) { return .recordShop }
        if type.conforms(to: .image) { return .photoStudio }
        if type.conforms(to: .spreadsheet) || type.conforms(to: .presentation) { return .postOffice }
        if type.conforms(to: .sourceCode) || type.conforms(to: .json) || type.conforms(to: .commaSeparatedText)
            || type.conforms(to: .xml) || type.conforms(to: .yaml) || type.conforms(to: .html) { return .designOffice }
        if type.conforms(to: .pdf) || type.conforms(to: .epub) || type.conforms(to: .rtf) || type.conforms(to: .text)
            || ["org.openxmlformats.wordprocessingml.document", "com.microsoft.word.doc", "com.apple.iwork.pages.sffpages"]
                .contains(type.identifier) { return .bookstore }
        if type.conforms(to: .archive) { return .warehouse }
        return nil
    }

    static let extensions: [BuildingKind: Set<String>] = [
        .workshop: ["dmg", "pkg", "mpkg", "app"],
        .warehouse: ["zip", "7z", "tar", "gz", "tgz", "bz2", "xz", "rar"],
        .designOffice: ["swift", "js", "ts", "tsx", "jsx", "py", "json", "csv", "rb", "go", "rs", "java", "kt",
                        "c", "h", "cpp", "m", "sh", "yml", "yaml", "toml", "xml", "html", "css"],
        .cinema: ["mov", "mp4", "mkv", "m4v", "avi", "webm"],
        .recordShop: ["m4a", "wav", "mp3", "flac", "aac", "aiff", "ogg"],
        .bookstore: ["pdf", "txt", "md", "rtf", "doc", "docx", "epub", "pages"],
        .postOffice: ["xlsx", "xls", "ods", "pptx", "ppt", "odp", "numbers", "key"],
        .photoStudio: ["jpg", "jpeg", "heic", "png", "gif", "tiff", "tif", "webp", "raw", "cr2", "nef", "arw", "dng", "bmp"],
    ]
}
