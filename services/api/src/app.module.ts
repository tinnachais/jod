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
import { AccountsService } from './auth/accounts.service';
import { AuthController } from './auth/auth.controller';
import { SmsSender } from './auth/sms';
import { AuthGuard } from './auth/auth.guard';
import { LineLogin } from './auth/line-login';
import { SessionTokens } from './auth/session-tokens';
import { TokenVerifier } from './auth/token-verifier';
import { UsersService } from './auth/users.service';
import { OnboardingService } from './operator/onboarding.service';
import { AdminController, OperatorController } from './operator/operator.controller';
import { OperatorSitesService } from './operator/operator-sites.service';
import { TeamService } from './operator/team.service';

@Module({
  controllers: [HealthController, AuthController, DiscoveryController, ConnectController, OperatorController, AdminController],
  providers: [Db, Clock, SiteRepository, DiscoveryService, IngestService, SecretResolver,
    TokenVerifier,
    SessionTokens,
    LineLogin,
    UsersService,
    AccountsService,
    SmsSender,
    AuthGuard,
    OperatorSitesService,
    OnboardingService,
    TeamService,
    { provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(requestId).forRoutes('*');
  }
}
