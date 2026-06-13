import OpenF1API from "./api";
import { getSession } from "./getSession";
import { DriverStanding } from "./interfaces/DriverStanding";
import { Session } from "./interfaces/Session";
import { OpenF1CacheService } from "../../services/cacheService";

const MAX_ATTEMPTS = 50;
const TIME_BETWEEN_ATTEMPTS = 1000 / 6;

const updateCacheIfValid = async (data: any[]) => {
  if (data && data.length > 0) {
    const first = data[0] as DriverStanding;
    if (first.meeting_key && first.session_key) {
      await OpenF1CacheService.updateCachedKeys(first.meeting_key, first.session_key);
    }
  }
};

const getLatestRaceSessionKey = async (): Promise<number | null> => {
  try {
    const year = new Date().getFullYear();
    const res = await OpenF1API.get<Session[]>('/sessions', {
      params: { session_type: 'Race', year },
    });
    if (Array.isArray(res.data) && res.data.length > 0) {
      const now = new Date();
      const pastRaces = res.data.filter(s => new Date(s.date_end) <= now);
      if (pastRaces.length > 0) {
        pastRaces.sort((a, b) => b.session_key - a.session_key);
        return pastRaces[0].session_key;
      }
    }
  } catch (error) {
    console.warn("Failed to fetch latest race session:", error);
  }
  return null;
};

export const getCurrentDriverStandings = async (): Promise<DriverStanding[]> => {
  // 1. Try fetching 'latest'
  try {
    const res = await OpenF1API.get<DriverStanding[] | { detail: string }>(
      '/championship_drivers?session_key=latest',
      { validateStatus: (status) => status === 200 || status === 404 }
    );

    if (res.status === 200 && Array.isArray(res.data) && res.data.length > 0) {
      await updateCacheIfValid(res.data);
      return res.data;
    }
  } catch (error) {
    console.warn("Initial 'latest' fetch failed, trying latest race...");
  }

  // 2. Try the latest completed race session
  try {
    const raceSessionKey = await getLatestRaceSessionKey();
    if (raceSessionKey) {
      console.log(`Trying latest race session_key: ${raceSessionKey}`);
      const res = await OpenF1API.get<DriverStanding[] | { detail: string }>(
        `/championship_drivers?session_key=${raceSessionKey}`,
        { validateStatus: (status) => status === 200 || status === 404 }
      );

      if (res.status === 200 && Array.isArray(res.data) && res.data.length > 0) {
        await updateCacheIfValid(res.data);
        return res.data;
      }
    }
  } catch (error) {
    console.warn("Latest race session fetch failed, trying cache...");
  }

  // 3. Try fetching from Cache as fallback
  try {
    const cached = await OpenF1CacheService.getCachedKeys();
    if (cached) {
      console.log(`Trying cached session_key: ${cached.session_key}`);
      const res = await OpenF1API.get<DriverStanding[] | { detail: string }>(
        `/championship_drivers?session_key=${cached.session_key}`,
        { validateStatus: (status) => status === 200 || status === 404 }
      );

      if (res.status === 200 && Array.isArray(res.data) && res.data.length > 0) {
        return res.data;
      }
    }
  } catch (error) {
    console.warn("Cache fetch failed, trying full fallback...");
  }

  // 4. Full Fallback: Search backwards from latest session
  try {
    const latestSession = await getSession('latest');
    let latestKey = latestSession.session_key;

    for (let i = 0; i < MAX_ATTEMPTS && latestKey > 0; i++) {
      console.log(`trying to fetch with ${latestKey}`);

      const response = await OpenF1API.get<DriverStanding[] | { detail: string }>(
        `/championship_drivers?session_key=${latestKey}`,
        { validateStatus: (status) => status === 200 || status === 404 }
      );

      if (response.status === 200 && Array.isArray(response.data) && response.data.length > 0) {
        await updateCacheIfValid(response.data);
        return response.data;
      }

      latestKey--;
      if (i < MAX_ATTEMPTS - 1) {
        await new Promise(resolve => setTimeout(resolve, TIME_BETWEEN_ATTEMPTS));
      }
    }
  } catch (error) {
    console.error("Error during fallback search:", error);
  }

  return [];
}