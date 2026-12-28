export const REQUEST_LIMIT_MS = 15_000;

export const answerWithin = (limitMs: number, send: (signal: AbortSignal) => Promise<Response>): Promise<Response> => {
  const timeout = new AbortController();
  const timer = setTimeout(
    () => timeout.abort(new DOMException("The request got no answer in time.", "TimeoutError")),
    limitMs,
  );
  return send(timeout.signal)
    .then(async (response) =>
      response.body === null ? response : new Response(await response.arrayBuffer(), response),
    )
    .finally(() => clearTimeout(timer));
};
