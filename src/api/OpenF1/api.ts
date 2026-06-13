import axios from 'axios';

const OpenF1API = axios.create({
  baseURL: 'https://api.openf1.org/v1',
  timeout: 10000,
});

const MAX_RETRIES = 3;

OpenF1API.interceptors.response.use(null, async (error) => {
  const config = error.config;
  if (!config || config._retryCount >= MAX_RETRIES) {
    return Promise.reject(error);
  }
  if (error.response?.status === 429) {
    config._retryCount = (config._retryCount || 0) + 1;
    const delay = 1000 * Math.pow(2, config._retryCount);
    console.warn(`Rate limited (429), retrying in ${delay}ms (attempt ${config._retryCount}/${MAX_RETRIES})`);
    await new Promise(resolve => setTimeout(resolve, delay));
    return OpenF1API(config);
  }
  return Promise.reject(error);
});

export default OpenF1API;