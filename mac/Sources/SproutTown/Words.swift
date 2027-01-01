import Foundation
import JavaScriptCore

/// The languages Sprout speaks. What it says is in JS/words.js, which the browser version uses too, and JS/words-mac.js.
public enum Language: String, CaseIterable {
    case ko, en, ja, zh

    /// Korean until the app has looked at who reads it: every phrase in the code is Korean.
    public static var current = ko { didSet { words.invokeMethod("speak", withArguments: [current.rawValue]) } }

    /// The first that Sprout speaks out of those its user reads.
    public static var preferred: Language { pick(UserDefaults.standard.stringArray(forKey: "AppleLanguages") ?? []) }
    private static func pick(_ tags: [String]) -> Language { Language(rawValue: words.invokeMethod("pick", withArguments: [tags]).toString())! }

    /// The one chosen for this app alone, in its menu or in System Settings; nil goes by the Mac's own.
    public static var chosen: Language? {
        let own = UserDefaults.standard.persistentDomain(forName: Bundle.main.bundleIdentifier ?? "") ?? [:]
        return (own["AppleLanguages"] as? [String]).map(pick)
    }

    /// Chooses for this app alone, in the place where System Settings does.
    public static func choose(_ language: Language?) {
        UserDefaults.standard.set(language.map { [$0.code] }, forKey: "AppleLanguages")
        current = preferred
    }

    public var name: String { [.ko: "한국어", .en: "English", .ja: "日本語", .zh: "简体中文"][self]! }
    /// As macOS names it.
    public var code: String { self == .zh ? "zh-Hans" : rawValue }
    /// What the text in a capture is read as, besides English.
    public var script: String { [.ja: "ja-JP", .zh: "zh-Hans"][self] ?? "ko-KR" }

    private static let context = JSContext()!
    fileprivate static let words: JSValue = {
        for name in ["words", "words-mac"] {
            context.evaluateScript(try! String(contentsOf: Bundle.module.url(forResource: name, withExtension: "js", subdirectory: "JS")!))
        }
        return context.objectForKeyedSubscript("Words")
    }()
}

/// A phrase in the language of whoever reads it. `text` is the Korean one; {0} in it is the first of `values`, {1} the second.
public func say(_ text: String, _ values: Any...) -> String {
    Language.words.invokeMethod("say", withArguments: [text] + values).toString()
}
