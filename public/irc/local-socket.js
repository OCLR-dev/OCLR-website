// The referee page owns pairing and commands. Select a transport before sending hello.
const secure = "wss://127.0.0.1:24820/oclr-irc/v1";
const plain = "ws://127.0.0.1:24819/oclr-irc/v1";
let active;

function connect(url) {
  let socket;
  try {
    socket = new WebSocket(url);
  } catch {
    if (url === secure) connect(plain);
    else self.postMessage({ type: "close" });
    return;
  }
  active = socket;
  let opened = false;
  const timeout =
    url === secure ? setTimeout(() => socket.close(), 2500) : undefined;
  socket.onopen = () => {
    clearTimeout(timeout);
    opened = true;
    self.postMessage({ type: "open" });
  };
  socket.onclose = () => {
    clearTimeout(timeout);
    if (!opened && url === secure) connect(plain);
    else self.postMessage({ type: "close" });
  };
  socket.onmessage = ({ data }) => {
    if (typeof data !== "string" || data.length > 512000) socket.close();
    else self.postMessage(data);
  };
}

self.onmessage = ({ data }) => {
  if (typeof data === "string" && active?.readyState === WebSocket.OPEN) {
    active.send(data);
  } else {
    active?.close();
  }
};
connect(secure);
