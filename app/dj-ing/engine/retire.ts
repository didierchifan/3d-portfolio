/**
 * The main thread's side of retiring a worklet processor (see worklet-scope.ts): asks it to stop for good
 * and waits for its answer, which only comes while the context renders. Gives up after `timeout` ms (a
 * suspended context never answers); the caller closes the context either way.
 */

import { RETIRE, RETIRED } from "./worklet-scope.ts";

export function retire(node: AudioWorkletNode, timeout = 300): Promise<boolean> {
  return new Promise((resolve) => {
    const port = node.port;
    const finish = (answered: boolean) => {
      clearTimeout(timer);
      port.removeEventListener("message", onMessage);
      resolve(answered);
    };
    const onMessage = (event: MessageEvent<{ type?: string }>) => {
      if (event.data?.type === RETIRED) finish(true);
    };
    port.addEventListener("message", onMessage);
    port.start();
    const timer = setTimeout(() => finish(false), timeout);
    port.postMessage({ type: RETIRE });
  });
}
