import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  fullName: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<{ user: AuthenticatedUser; accessToken: string }> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('An account with this email already exists.');
    }

    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
    });

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName ?? null,
      },
      select: SAFE_USER_SELECT,
    });

    const accessToken = await this.signAccessToken(user);
    return { user, accessToken };
  }

  async login(dto: LoginDto): Promise<{ user: AuthenticatedUser; accessToken: string }> {
    const userRecord = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: {
        ...SAFE_USER_SELECT,
        passwordHash: true,
      },
    });

    if (!userRecord) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const passwordValid = await argon2.verify(userRecord.passwordHash, dto.password);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password.');
    }

    const user: AuthenticatedUser = {
      id: userRecord.id,
      email: userRecord.email,
      fullName: userRecord.fullName,
      createdAt: userRecord.createdAt,
      updatedAt: userRecord.updatedAt,
    };

    const accessToken = await this.signAccessToken(user);
    return { user, accessToken };
  }

  async me(userId: string): Promise<AuthenticatedUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });

    if (!user) {
      throw new UnauthorizedException('User not found.');
    }

    return user;
  }

  private async signAccessToken(user: Pick<AuthenticatedUser, 'id' | 'email'>): Promise<string> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
    };
    return this.jwtService.signAsync(payload);
  }
}
