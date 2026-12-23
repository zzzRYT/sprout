// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "SproutMac",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "Sprout", targets: ["SproutMac"]),
    ],
    targets: [
        .target(name: "SproutTown", resources: [.copy("JS"), .copy("SyntheticPrints.archive")]),
        .executableTarget(name: "SproutMac", dependencies: ["SproutTown"], resources: [.copy("JournalArt")]),
        .testTarget(name: "SproutTownTests", dependencies: ["SproutTown", "SproutMac"],
                    resources: [.copy("Fixtures"), .copy("SyntheticExpenses.png")]),
    ]
)
