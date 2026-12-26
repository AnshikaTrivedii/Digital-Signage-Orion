import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDemoEnquiryDto } from './dto/create-demo-enquiry.dto';

@Injectable()
export class DemoEnquiriesService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateDemoEnquiryDto, meta?: { sourceIp?: string; userAgent?: string }) {
    return this.prisma.demoEnquiry.create({
      data: {
        fullName: dto.fullName.trim(),
        companyName: dto.companyName.trim(),
        businessEmail: dto.businessEmail.trim().toLowerCase(),
        phoneNumber: dto.phoneNumber.trim(),
        numberOfScreens: dto.numberOfScreens.trim(),
        message: dto.message.trim(),
        sourceIp: meta?.sourceIp,
        userAgent: meta?.userAgent,
      },
      select: {
        id: true,
        createdAt: true,
      },
    });
  }
}
