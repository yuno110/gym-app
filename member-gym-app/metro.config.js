const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// 생성된 회원 SDK는 앱 폴더 밖에 있다. 복사하지 않고 그 자리에서 읽는다.
const sdkFolder = path.resolve(__dirname, '../contracts/generated/member');
config.watchFolders = [...config.watchFolders, sdkFolder];

// SDK는 './sdk.gen.js'처럼 .js로 import하지만 실제 파일은 .ts다. SDK 안의 import만 확장자를 떼고 찾는다.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromSdk = context.originModulePath.startsWith(sdkFolder + path.sep);
  const name =
    fromSdk && moduleName.startsWith('.') ? moduleName.replace(/\.js$/, '') : moduleName;
  return context.resolveRequest(context, name, platform);
};

module.exports = config;
