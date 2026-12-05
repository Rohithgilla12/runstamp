const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

// Xcode 27 only builds deployment targets from 15.0, and several pods
// (GoogleSignIn, GTM*, SDWebImage, PromisesObjC, ReachabilitySwift, RNSVG)
// still declare 9.0–12.4. Raise every pod to the app's own minimum.
const MIN_IOS = '15.1';
const MARKER = '# withXcode27Pods';

const PATCH = `
    ${MARKER}: raise pods below iOS ${MIN_IOS} (see plugins/withXcode27Pods.js).
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |config|
        if config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'].to_f < ${MIN_IOS}
          config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MIN_IOS}'
        end
      end
    end
`;

module.exports = function withXcode27Pods(config) {
  return withDangerousMod(config, [
    'ios',
    async (cfg) => {
      const podfilePath = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let contents = fs.readFileSync(podfilePath, 'utf8');
      if (contents.includes(MARKER)) return cfg;

      const postInstall = /(post_install do \|installer\|)/;
      if (!postInstall.test(contents)) {
        throw new Error('withXcode27Pods: could not find post_install block in Podfile');
      }
      fs.writeFileSync(podfilePath, contents.replace(postInstall, `$1${PATCH}`));
      return cfg;
    },
  ]);
};
