import OpenF1API from "./api";
import { DriverStanding } from "./interfaces/DriverStanding";
import { Session } from "./interfaces/Session";

export interface GpWeekend {
  meetingKey: number;
  /** Where it's held, e.g. "Monza" */
  location: string;
  countryCode: string;
  date: Date;
  /** Championship points per driver number after the weekend; null if it hasn't happened yet */
  standings: Map<number, number> | null;
}

/**
 * Every GP weekend of the season in date order, with the championship standings after each one.
 * Past weekends with no standings data (e.g. cancelled races) are left out.
 */
export const getSeasonProgress = async (year: number): Promise<GpWeekend[]> => {
  // session_type "Race" covers both sprints and races
  const { data: sessions } = await OpenF1API.get<Session[]>('/sessions', {
    params: { year, session_type: 'Race' },
  });
  if (!sessions.length) return [];

  // One request for the whole season's standings, grouped by session
  const firstKey = Math.min(...sessions.map(s => s.session_key));
  const { data: standings } = await OpenF1API.get<DriverStanding[]>(`/championship_drivers?session_key>=${firstKey}`);
  const bySession = new Map<number, Map<number, number>>();
  for (const s of Array.isArray(standings) ? standings : []) {
    let points = bySession.get(s.session_key);
    if (!points) bySession.set(s.session_key, (points = new Map()));
    points.set(s.driver_number, s.points_current);
  }

  const byMeeting = new Map<number, Session[]>();
  for (const s of sessions) byMeeting.set(s.meeting_key, [...(byMeeting.get(s.meeting_key) ?? []), s]);

  const now = Date.now();
  const weekends: GpWeekend[] = [];
  for (const [meetingKey, meetingSessions] of byMeeting) {
    // Standings after the weekend's last points-scoring session (the race, after any sprint)
    const latestFirst = [...meetingSessions].sort((a, b) => Date.parse(b.date_start) - Date.parse(a.date_start));
    const withData = latestFirst.find(s => bySession.has(s.session_key));
    const finished = Date.parse(latestFirst[0].date_end) < now;
    if (!withData && finished) continue;

    weekends.push({
      meetingKey,
      location: latestFirst[0].location,
      countryCode: latestFirst[0].country_code,
      date: new Date(latestFirst[0].date_start),
      standings: withData ? bySession.get(withData.session_key)! : null,
    });
  }
  return weekends.sort((a, b) => a.date.getTime() - b.date.getTime());
};
