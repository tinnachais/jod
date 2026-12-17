import { Body, Controller, Get, Header, HttpCode, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import type { Principal } from '../auth/access';
import { AuthGuard, CurrentPrincipal } from '../auth/auth.guard';
import { OnboardingService } from './onboarding.service';
import { OperatorSitesService } from './operator-sites.service';
import { TeamService } from './team.service';

/** Authenticated operator portal API (x-access: operator). Scope is always resolved server-side. */
@Controller()
@UseGuards(AuthGuard)
export class OperatorController {
  constructor(
    private readonly sites: OperatorSitesService,
    private readonly onboarding: OnboardingService,
    private readonly team: TeamService,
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

  // ---------- Team (O08) ----------
  @Get('operator/orgs/:orgId/team')
  @Header('Cache-Control', 'no-store')
  getTeam(@CurrentPrincipal() p: Principal, @Param('orgId') orgId: string) {
    return this.team.team(p, orgId);
  }

  @Post('operator/orgs/:orgId/invitations')
  @Header('Cache-Control', 'no-store')
  invite(@CurrentPrincipal() p: Principal, @Param('orgId') orgId: string, @Body() body: unknown) {
    return this.team.invite(p, orgId, body);
  }

  @Post('operator/orgs/:orgId/invitations/:invitationId/revoke')
  @HttpCode(200)
  revokeInvitation(@CurrentPrincipal() p: Principal, @Param('orgId') orgId: string, @Param('invitationId') id: string) {
    return this.team.revokeInvitation(p, orgId, id);
  }

  @Patch('operator/orgs/:orgId/members/:memberId')
  updateMember(@CurrentPrincipal() p: Principal, @Param('orgId') orgId: string, @Param('memberId') id: string, @Body() body: unknown) {
    return this.team.updateMember(p, orgId, id, body);
  }

  @Post('operator/orgs/:orgId/members/:memberId/revoke')
  @HttpCode(200)
  revokeMember(@CurrentPrincipal() p: Principal, @Param('orgId') orgId: string, @Param('memberId') id: string, @Body() body: unknown) {
    return this.team.revokeMember(p, orgId, id, body);
  }

  // The token travels in the body, never in a URL, so it stays out of access logs.
  @Post('operator/invitations/preview')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  previewInvitation(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.team.previewInvitation(p, body);
  }

  @Post('operator/invitations/accept')
  acceptInvitation(@CurrentPrincipal() p: Principal, @Body() body: unknown) {
    return this.team.acceptInvitation(p, body);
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
