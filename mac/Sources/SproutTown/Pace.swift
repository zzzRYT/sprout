import Foundation

/// How many frames a second this computer can afford. A slow one shows fewer of them instead of falling behind, so the
/// town never takes much more than a fifth of one core. Motion follows the clock, so nothing in it slows down.
public struct Pace {
    static let steps = [60, 30, 20, 15, 10]
    private var cost: TimeInterval = 0
    public private(set) var limit = 60

    public init() {}

    /// Reports what one frame took. A whole new picture now and then counts as no more than a tenth of a second.
    public mutating func add(_ seconds: TimeInterval) {
        cost += (min(seconds, 0.1) - cost) * 0.1
        // A little more room is asked for on the way up, so it doesn't hop between two rates.
        limit = Self.steps.first { cost * Double($0) <= ($0 > limit ? 0.15 : 0.2) } ?? Self.steps.last!
    }
}
