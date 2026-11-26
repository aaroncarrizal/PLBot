import { getDriversInfo } from "../../api/OpenF1/getDriversInfo";
import { getLatestDriverInfo } from "../../api/OpenF1/getLatestDriverInfo";
import { DriverStanding } from "../../api/OpenF1/interfaces/DriverStanding";
import { Driver } from "../../api/OpenF1/interfaces/Driver";
import { FormattedDriverStanding } from "../../api/OpenF1/interfaces/FormattedDriverStanding";

export const formatDriverStandings = async (driverStandings: DriverStanding[], sessionKey?: number): Promise<FormattedDriverStanding[]> => {
  if (!sessionKey) {
    sessionKey = driverStandings[0].session_key;
  }
  const driversInfo = await getDriversInfo(sessionKey);
  const driversByNumber = new Map<number, Driver>(driversInfo.map(d => [d.driver_number, d]));

  // standings can include drivers who didn't take part in this session
  const missing = driverStandings.filter(s => !driversByNumber.has(s.driver_number));
  const missingInfo = await Promise.all(missing.map(s => getLatestDriverInfo(s.driver_number)));
  for (const driver of missingInfo) {
    if (driver) driversByNumber.set(driver.driver_number, driver);
  }

  const formated: FormattedDriverStanding[] = [];
  for (const standing of driverStandings) {
    const driver = driversByNumber.get(standing.driver_number);
    if (!driver) continue;
    formated.push({
      name: driver.first_name + " " + driver.last_name,
      driverNumber: driver.driver_number,
      team: driver.team_name,
      points: standing.points_current,
      position: standing.position_current,
      acronym: driver.first_name.toUpperCase().charAt(0) + driver.last_name.toUpperCase().charAt(0) + driver.driver_number.toString(),
      headshot: driver.headshot_url,
      teamColor: driver.team_colour,
    })
  }

  // sort formated by position
  formated.sort((a, b) => a.position - b.position);
  return formated
}
