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
    /// Small favors done by hand. Like the rest below, absent in older saves.
    public fileprivate(set) var helped: Int?
    /// Seconds and times by `Habit`, breaks the user came back from, and materials all of it brought.
    fileprivate(set) var habits: [Double]?
    public fileprivate(set) var breaks: Int?
    public fileprivate(set) var gathered: Int?
    public func amount(of habit: Habit) -> Double { habits?[habit.rawValue] ?? 0 }
    public var ripeness: Double { min(seconds / 28800, 1) }
}

extension TownState {
    public enum Activity {
        /// `alone` where only the time is known and nothing the hands did in it. `idle` since the last touch: the first
        /// minutes away still count as work, but the break began with them.
        case work(TimeInterval, alone: Bool = false, idle: TimeInterval = 0)
        case rest(TimeInterval), arrivals(Int), material, switched, capture
        /// Seconds of the work spent this way.
        case hands(Habit, TimeInterval)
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
        }
        // Only the part of an interval that lies within today.
        func today(_ elapsed: TimeInterval) -> TimeInterval {
            elapsed.isFinite ? min(max(0, elapsed), date.timeIntervalSince(calendar.startOfDay(for: date))) : 0
        }
        switch event {
        case .work(let elapsed, let alone, let idle):
            let worked = today(elapsed), began = date.addingTimeInterval(-max(worked, idle))
            journal?.seconds += worked
            meetHelper()
            if let seen = helper!.seen, began.timeIntervalSince(seen) >= Rules.pause, helper!.streak ?? 0 >= Rules.streak {
                helper!.streak = 0
                let before = journal?.breaks ?? 0
                journal?.breaks = before + 1
                gather(Double(Rules.breakReward))
            }
            helper!.seen = date.addingTimeInterval(-idle)
            helper!.streak = (helper!.streak ?? 0) + worked
            gather(worked / (alone ? Rules.workAlone : Rules.work))
        case .hands(let habit, let elapsed): spend(today(elapsed), on: habit)
        case .rest(let elapsed): journal?.rest += today(elapsed)
        case .arrivals(let count):
            guard count > 0 else { return reset }
            journal?.trash += count
            population += count
            develop(at: clock)
            startQueued(at: clock)
        case .capture: journal?.captures += 1
        case .material:
            journal?.materials += 1
            spend(1, on: .carrying)
        case .switched:
            journal?.switches += 1
            spend(1, on: .visiting)
        case .helped(let count):
            let before = journal?.helped ?? 0
            journal?.helped = before + 1
            gather(Double(count))
        case nil: return reset
        }
        return true
    }

    private mutating func spend(_ amount: Double, on habit: Habit) {
        let none = [Double](repeating: 0, count: Habit.allCases.count)
        var today = journal?.habits ?? none, ever = helper?.habits ?? none
        today[habit.rawValue] += amount
        ever[habit.rawValue] += amount
        journal?.habits = today
        meetHelper()
        helper!.habits = ever
        gather(amount / habit.perMaterial)
    }

    /// Materials come whole; the part of the next one is kept.
    private mutating func gather(_ share: Double) {
        meetHelper()
        let all = (helper!.spare ?? 0) + share, whole = all.rounded(.down)
        helper!.spare = all - whole
        stock = materials + Int(whole)
        let before = journal?.gathered ?? 0
        journal?.gathered = before + Int(whole)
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
