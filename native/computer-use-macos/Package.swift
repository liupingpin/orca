// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "OrcaComputerUseMacOS",
    platforms: [
        // The helper's Info.plist uses this target independently of the desktop app.
        .macOS("13.4")
    ],
    products: [
        .library(
            name: "OrcaComputerUseMacOSCore",
            targets: ["OrcaComputerUseMacOSCore"]
        ),
        .executable(
            name: "orca-computer-use-macos",
            targets: ["OrcaComputerUseMacOS"]
        )
    ],
    targets: [
        .target(
            name: "OrcaComputerUseMacOSCore",
            path: "Sources/OrcaComputerUseMacOSCore"
        ),
        .executableTarget(
            name: "OrcaComputerUseMacOS",
            dependencies: ["OrcaComputerUseMacOSCore"],
            path: "Sources/OrcaComputerUseMacOS"
        ),
        .testTarget(
            name: "OrcaComputerUseMacOSTests",
            dependencies: ["OrcaComputerUseMacOSCore"],
            path: "Tests/OrcaComputerUseMacOSTests"
        )
    ]
)
