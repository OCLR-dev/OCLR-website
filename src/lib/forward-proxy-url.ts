export function isForwardProxyURL(value: string) {
  const proxy = URL.parse(value);
  if (
    !proxy ||
    !["http:", "https:"].includes(proxy.protocol) ||
    proxy.pathname !== "/" ||
    proxy.search ||
    proxy.hash
  )
    return false;
  try {
    // ProxyAgent decodes URL credentials before sending Basic authentication.
    decodeURIComponent(proxy.username);
    decodeURIComponent(proxy.password);
    return true;
  } catch {
    return false;
  }
}
