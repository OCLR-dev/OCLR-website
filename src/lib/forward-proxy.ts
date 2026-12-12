import { ProxyAgent } from "undici";

/** Each caller owns its connection pool, including when its proxy changes. */
export function createProxyFetch() {
  let current: { url: string; agent: ProxyAgent } | undefined;

  return function proxyFetch(proxyURL?: string): typeof fetch | undefined {
    if (current && current.url !== proxyURL) {
      void current.agent.close();
      current = undefined;
    }
    if (!proxyURL) return undefined;
    current ??= {
      url: proxyURL,
      agent: new ProxyAgent({ uri: proxyURL, proxyTunnel: true }),
    };
    const dispatcher = current.agent;
    return (input, init) => {
      const options = { ...init, dispatcher };
      return fetch(input, options);
    };
  };
}
