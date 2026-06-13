import User, { IUser } from '../models/user';
import { UserDTO } from '../dto/userDto';

class UserService {
  public async createUser(userDTO: UserDTO): Promise<IUser> {
    return User.findOneAndUpdate(
      { discordId: userDTO.discordId },
      { $set: { ...userDTO } },
      { upsert: true, new: true },
    );
  }
}

export default new UserService();
