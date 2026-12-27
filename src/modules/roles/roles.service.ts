import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Role } from './entities/role.entity';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';

const LOCKED_ROLES = ['admin', 'user'];

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role)
    private readonly roleRepo: Repository<Role>,
  ) {}

  findAll() {
    return this.roleRepo.find({ order: { id: 'ASC' } });
  }

  async findOne(id: number) {
    const role = await this.roleRepo.findOne({ where: { id } });
    if (!role) throw new NotFoundException('Role tidak ditemukan');
    return role;
  }

  async create(dto: CreateRoleDto) {
    const name = dto.name.trim().toLowerCase();
    const exists = await this.roleRepo.findOne({ where: { name } });
    if (exists) throw new ConflictException('Nama role sudah digunakan');

    const role = this.roleRepo.create({
      name,
      description: dto.description ?? null,
    });
    return this.roleRepo.save(role);
  }

  async update(id: number, dto: UpdateRoleDto) {
    const role = await this.findOne(id);

    if (dto.name !== undefined) {
      const normalized = dto.name.trim().toLowerCase();
      if (LOCKED_ROLES.includes(role.name) && normalized !== role.name) {
        throw new BadRequestException('Nama role bawaan tidak boleh diubah');
      }

      const exists = await this.roleRepo.findOne({
        where: { name: normalized },
      });
      if (exists && exists.id !== id) {
        throw new ConflictException('Nama role sudah digunakan');
      }
      role.name = normalized;
    }

    if (dto.description !== undefined) {
      role.description = dto.description;
    }

    return this.roleRepo.save(role);
  }

  async remove(id: number) {
    const role = await this.roleRepo.findOne({
      where: { id },
      relations: { users: true },
    });
    if (!role) throw new NotFoundException('Role tidak ditemukan');

    if (LOCKED_ROLES.includes(role.name)) {
      throw new BadRequestException('Role bawaan sistem tidak dapat dihapus');
    }

    if (role.users && role.users.length > 0) {
      throw new ConflictException(
        'Role masih digunakan oleh user dan tidak dapat dihapus',
      );
    }

    await this.roleRepo.remove(role);
    return { message: 'Role berhasil dihapus' };
  }
}