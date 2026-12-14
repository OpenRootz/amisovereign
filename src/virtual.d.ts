declare module 'virtual:site-config' {
  const config: import('./lib/detect.ts').ClientConfig;
  export default config;
}
