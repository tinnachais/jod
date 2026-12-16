import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Clock } from './common/clock';
import { ErrorFilter } from './common/error.filter';
import { requestId } from './common/request-id';
import { ConnectController } from './connect/connect.controller';
import { IngestService } from './connect/ingest.service';
import { SecretResolver } from './connect/secrets';
import { Db } from './db/db.service';
import { DiscoveryController } from './discovery/discovery.controller';
import { DiscoveryService } from './discovery/discovery.service';
import { SiteRepository } from './discovery/site.repository';
import { HealthController } from './health/health.controller';

@Module({
  controllers: [HealthController, DiscoveryController, ConnectController],
  providers: [Db, Clock, SiteRepository, DiscoveryService, IngestService, SecretResolver, { provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requestId).forRoutes('*');
  }
}
