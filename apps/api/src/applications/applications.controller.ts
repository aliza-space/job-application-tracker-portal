import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { okResponse } from '../common/utils/api-response';
import { ApplicationsService } from './applications.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { LinkApplicationContactDto } from './dto/link-application-contact.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';
import { UpdateApplicationStageDto } from './dto/update-application-stage.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';

@Controller('applications')
@UseGuards(JwtAuthGuard)
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateApplicationDto) {
    const application = await this.applicationsService.create(user.id, dto);
    return okResponse(application);
  }

  @Get()
  async findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListApplicationsQueryDto,
  ) {
    const { items, meta } = await this.applicationsService.findAll(user.id, query);
    return okResponse(items, meta);
  }

  @Get(':id')
  async findOne(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const application = await this.applicationsService.findOne(user.id, id);
    return okResponse(application);
  }

  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationDto,
  ) {
    const application = await this.applicationsService.update(user.id, id, dto);
    return okResponse(application);
  }

  @Patch(':id/stage')
  async updateStage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateApplicationStageDto,
  ) {
    const application = await this.applicationsService.updateStage(user.id, id, dto);
    return okResponse(application);
  }

  @Delete(':id')
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const result = await this.applicationsService.remove(user.id, id);
    return okResponse(result);
  }

  @Get(':id/contacts')
  async listContacts(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const contacts = await this.applicationsService.listContacts(user.id, id);
    return okResponse(contacts);
  }

  @Post(':id/contacts')
  @HttpCode(HttpStatus.CREATED)
  async linkContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: LinkApplicationContactDto,
  ) {
    const association = await this.applicationsService.linkContact(user.id, id, dto);
    return okResponse(association);
  }

  @Delete(':id/contacts/:contactId')
  async unlinkContact(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Param('contactId') contactId: string,
  ) {
    const result = await this.applicationsService.unlinkContact(user.id, id, contactId);
    return okResponse(result);
  }
}
