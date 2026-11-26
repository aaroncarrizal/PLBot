import OpenF1API from "./api";
import { Driver } from "./interfaces/Driver";

// Most recent driver entry, for drivers absent from a given session
export const getLatestDriverInfo = async (driver_number: number): Promise<Driver | undefined> => {
  const res = await OpenF1API.get<Driver[]>(`/drivers`, {
    params: {
      driver_number: driver_number
    }
  });
  return res.data.at(-1);
}
