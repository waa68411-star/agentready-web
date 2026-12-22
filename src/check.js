export function check(data) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./check-worker.js', import.meta.url), {
      type: 'module',
    });
    const done = (error, result) => {
      clearTimeout(timer);
      worker.terminate();
      if (error) reject(Error(error));
      else resolve(result);
    };
    const timer = setTimeout(
      () => done('Analysis exceeded the 12 second limit.'),
      12000,
    );
    worker.onerror = () =>
      done('The audit worker could not load. Refresh and try again.');
    worker.onmessage = (event) => done(event.data.error, event.data.result);
    worker.postMessage(data);
  });
}
