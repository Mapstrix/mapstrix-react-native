require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'MapstrixReactNative'
  s.version        = package['version']
  s.summary        = package['description']
  s.license        = package['license']
  s.author         = 'Mapstrix'
  s.homepage       = 'https://mapstrix.com'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Rendering: unmodified MapLibre Native (the SDK's Swift package uses 6.31; 6.30 is the newest pod).
  s.dependency 'MapLibre', '~> 6.30'

  # MapstrixSDK/ is the native iOS SDK, copied in by scripts/build-ios-sdk.mjs.
  s.source_files = '*.swift', 'MapstrixSDK/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
