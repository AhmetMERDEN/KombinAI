Pod::Spec.new do |s|
  s.name = 'StudioFrames'
  s.version = '1.0.0'
  s.summary = 'In-memory studio camera sampling'
  s.homepage = 'https://github.com/AhmetMERDEN/KombinAI'
  s.license = { :type => 'Proprietary' }
  s.author = 'KombinAI'
  s.platform = :ios, '16.4'
  s.source = { :git => 'https://github.com/AhmetMERDEN/KombinAI.git' }
  s.static_framework = true
  s.source_files = '*.swift'
  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoCamera'
end
