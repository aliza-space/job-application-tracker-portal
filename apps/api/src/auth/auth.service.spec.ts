import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: jest.Mock;
      create: jest.Mock;
    };
  };
  let jwtService: { signAsync: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    jwtService = {
      signAsync: jest.fn().mockResolvedValue('signed.jwt.token'),
    };
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService as unknown as JwtService,
    );
  });

  it('hashes password with Argon2id on register and never exposes passwordHash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }) => ({
      id: 'usr_1',
      email: data.email,
      fullName: data.fullName,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const result = await service.register({
      email: 'test@example.com',
      password: 'Password123!',
      fullName: 'Test User',
    });

    const createCall = prisma.user.create.mock.calls[0][0];
    expect(createCall.data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await argon2.verify(createCall.data.passwordHash, 'Password123!')).toBe(true);
    expect(result.accessToken).toBe('signed.jwt.token');
    expect((result.user as unknown as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('throws ConflictException when registering duplicate email', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'usr_existing' });

    await expect(
      service.register({ email: 'dup@example.com', password: 'Password123!' }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws UnauthorizedException on invalid login password', async () => {
    const hash = await argon2.hash('CorrectPassword123!', { type: argon2.argon2id });
    prisma.user.findUnique.mockResolvedValue({
      id: 'usr_1',
      email: 'test@example.com',
      fullName: null,
      passwordHash: hash,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      service.login({ email: 'test@example.com', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
