import Foundation

/// One local calendar day. Never measured on the accelerated building clock.
public struct Journal: Codable, Equatable {
    public let day: Int
    public fileprivate(set) var seconds: TimeInterval = 0
    public fileprivate(set) var trash = 0
    public fileprivate(set) var materials = 0
    public fileprivate(set) var switches = 0
    /// Time away from the keyboard and mouse.
    public fileprivate(set) var rest: TimeInterval = 0
    public fileprivate(set) var captures = 0
    /// Times the user helped the town. Absent in older saves.
    public internal(set) var helped: Int?
    public var ripeness: Double { min(seconds / 28800, 1) }
}

extension TownState {
    public enum Activity {
        case work(TimeInterval), rest(TimeInterval), arrivals(Int), material, switched, capture
        /// The user helped, and won this many materials by it.
        case helped(Int)
    }

    @discardableResult
    public mutating func record(_ event: Activity?, at date: Date, calendar: Calendar = .current) -> Bool {
        let day = Rules.daySerial(date, calendar: calendar)
        let reset = journal?.day != day
        if reset {
            stock = materials
            journal = Journal(day: day)
            helper?.chores.removeAll { $0.done != nil }
        }
        // Only the part of an interval that lies within today.
        func today(_ elapsed: TimeInterval) -> TimeInterval {
            elapsed.isFinite ? min(max(0, elapsed), date.timeIntervalSince(calendar.startOfDay(for: date))) : 0
        }
        switch event {
        case .work(let elapsed): journal?.seconds += today(elapsed)
        case .rest(let elapsed): journal?.rest += today(elapsed)
        case .arrivals(let count):
            guard count > 0 else { return reset }
            journal?.trash += count
            population += count
            develop(at: clock)
            startQueued(at: clock)
        case .capture: journal?.captures += 1
        case .material:
            stock = materials + 1
            journal?.materials += 1
        case .switched: journal?.switches += 1
        case .helped(let count):
            stock = materials + count
            let before = journal?.helped ?? 0
            journal?.helped = before + 1
        case nil: return reset
        }
        return true
    }

    /// Finished cottages, one resident each, in every land: residents belong to the whole town. Shops and landmarks house no one.
    public var homes: Int {
        buildings.filter { $0.canDemolish && $0.design.kind == .cottage }.count
    }
    public var shortage: Int { max(0, population - homes) }

    /// Count reservations immediately. A collapsed building frees its slot once its lot can be reused.
    public var occupied: Int {
        func present(_ demolition: Date?) -> Bool {
            guard let demolition else { return true }
            return clock.timeIntervalSince(demolition) < Rules.collapseDuration
        }
        return buildings.filter { $0.land == land && $0.mergedInto == nil && present($0.demolition) }.count
            + monuments.filter { $0.land == land && present($0.demolition) }.count
    }
}
