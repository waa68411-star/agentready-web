import { audit, paste } from './audit.js';
onmessage = ({ data }) => {
  try {
    postMessage({
      result: audit(typeof data === 'string' ? paste(data) : data),
    });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
