import SwiftUI
import WidgetKit

// M0-E skeleton: a static entry only. Garden PNG via the App Group arrives in M4.
struct SproutEntry: TimelineEntry {
  let date: Date
}

struct SproutProvider: TimelineProvider {
  func placeholder(in context: Context) -> SproutEntry { SproutEntry(date: .now) }

  func getSnapshot(in context: Context, completion: @escaping (SproutEntry) -> Void) {
    completion(SproutEntry(date: .now))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<SproutEntry>) -> Void) {
    completion(Timeline(entries: [SproutEntry(date: .now)], policy: .never))
  }
}

struct SproutWidgetView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    switch family {
    case .accessoryCircular:
      Image(systemName: "leaf.fill").accessibilityLabel("Sprout 정원")
    case .accessoryRectangular:
      Label("Sprout 정원", systemImage: "leaf.fill")
    default:
      VStack(spacing: 6) {
        Image(systemName: "leaf.fill").font(.largeTitle).foregroundStyle(.green)
        Text("Sprout").font(.headline)
      }
      .accessibilityElement(children: .combine)
    }
  }
}

struct SproutWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "SproutWidget", provider: SproutProvider()) { _ in
      if #available(iOS 17.0, *) {
        SproutWidgetView().containerBackground(.fill.tertiary, for: .widget)
      } else {
        SproutWidgetView()
      }
    }
    .configurationDisplayName("Sprout 정원")
    .description("정원을 열어 볼 수 있어요.")
    .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular])
  }
}

@main
struct SproutWidgetBundle: WidgetBundle {
  var body: some Widget {
    SproutWidget()
  }
}
