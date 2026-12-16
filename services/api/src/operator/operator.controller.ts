import { Body, Controller, Get, Header, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { Principal } from '../auth/access';
import { AuthGuard, CurrentPrincipal } from '../auth/auth.guard';
import { OnboardingService } from './onboarding.service';
import { OperatorSitesService } from './operator-sites.service';

/** Authenticated operator portal API (x-access: operator). Scope is always resolved server-side. */
@Controller()
@UseGuards(AuthGuard)
export class OperatorController {
  constructor(
    private readonly sites: OperatorSitesService,
    private readonly onboarding: OnboardingService,
  ) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentPrincipal() p: Principal) {
    return this.onboarding.me(p);
  }

  @Get('operator/sites')
  @Header('Cache-Control', 'no-store')
  listSites(@CurrentPrincipal() p: Principal, @Query('orgId') orgId?: string) {
    return this.sites.list(p, orgId && /^[0-9a-f-]{36}$/i.test(orgId) ? orgId : undefined);
  }

  @Post('operator/sites')
  createSite(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.sites.create(p, body);
  }

  @Get('operator/sites/:siteId/draft')
  @Header('Cache-Control', 'no-store')
  getDraft(@CurrentPrincipal() p: Principal, @Param('siteId') id: string) {
    return this.sites.getDraft(p, id);
  }

  @Put('operator/sites/:siteId/draft')
  saveDraft(@CurrentPrincipal() p: Principal, @Param('siteId') id: string, @Body() body: unknown) {
    return this.sites.saveDraft(p, id, body);
  }

  @Post('operator/sites/:siteId/submit')
  submit(@CurrentPrincipal() p: Principal, @Param('siteId') id: string, @Body() body: unknown) {
    return this.sites.submit(p, id, body);
  }

  @Post('operator/sites/:siteId/withdraw')
  withdraw(@CurrentPrincipal() p: Principal, @Param('siteId') id: string) {
    return this.sites.withdraw(p, id);
  }

  @Post('operator/claims')
  createClaim(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.onboarding.createClaim(p, body);
  }

  @Get('operator/claims')
  @Header('Cache-Control', 'no-store')
  myClaims(@CurrentPrincipal() p: Principal) {
    return this.onboarding.myClaims(p);
  }

  @Get('operator/integrations')
  @Header('Cache-Control', 'no-store')
  integrations(@CurrentPrincipal() p: Principal, @Query('orgId') orgId?: string) {
    return this.onboarding.listIntegrations(p, orgId);
  }

  @Post('operator/integrations')
  createIntegration(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.onboarding.createIntegration(p, body);
  }

  @Post('operator/integrations/:integrationId/mappings')
  proposeMapping(@CurrentPrincipal() p: Principal, @Param('integrationId') id: string, @Body() body: unknown) {
    return this.onboarding.proposeMapping(p, id, body);
  }
}

/** Platform moderation/ops API (x-access: moderator / platform_ops / platform_admin). */
@Controller('admin')
@UseGuards(AuthGuard)
export class AdminController {
  constructor(private readonly onboarding: OnboardingService) {}

  @Get('moderation')
  @Header('Cache-Control', 'no-store')
  queue(@CurrentPrincipal() p: Principal, @Query('type') type?: string) {
    return this.onboarding.moderationQueue(p, type);
  }

  @Get('site-versions/:versionId')
  @Header('Cache-Control', 'no-store')
  version(@CurrentPrincipal() p: Principal, @Param('versionId') id: string) {
    return this.onboarding.versionForReview(p, id);
  }

  @Post('site-versions/:versionId/decision')
  decideVersion(@CurrentPrincipal() p: Principal, @Param('versionId') id: string, @Body() body: unknown) {
    return this.onboarding.decideVersion(p, id, body);
  }

  @Post('claims/:claimId/decision')
  decideClaim(@CurrentPrincipal() p: Principal, @Param('claimId') id: string, @Body() body: unknown) {
    return this.onboarding.decideClaim(p, id, body);
  }

  @Get('integrations')
  @Header('Cache-Control', 'no-store')
  allIntegrations(@CurrentPrincipal() p: Principal, @Query('orgId') orgId?: string) {
    return this.onboarding.listIntegrations(p, orgId);
  }

  @Post('integrations/:integrationId/enable')
  enable(@CurrentPrincipal() p: Principal, @Param('integrationId') id: string, @Body() body: unknown) {
    return this.onboarding.setIntegrationEnabled(p, id, body);
  }

  @Post('mappings/:mappingId/authority')
  authority(@CurrentPrincipal() p: Principal, @Param('mappingId') id: string, @Body() body: unknown) {
    return this.onboarding.setAuthority(p, id, body);
  }

  @Get('audit')
  @Header('Cache-Control', 'no-store')
  auditLog(@CurrentPrincipal() p: Principal, @Query('targetId') targetId?: string) {
    return this.onboarding.auditLog(p, targetId);
  }
}
