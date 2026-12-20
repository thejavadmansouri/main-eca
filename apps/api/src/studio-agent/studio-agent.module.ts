import { Module } from '@nestjs/common';
import { DesignLibraryModule } from '../design-library/design-library.module';
import { PrismaModule } from '../prisma/prisma.module';
import { WoodIndustryModule } from '../wood-industry/wood-industry.module';
import { AgentRunnerService } from './agent-runner.service';
import { AgentAccessTokenGuard } from './agent-token.guard';
import { AgentTokenService } from './agent-token.service';
import { AiSettingsService } from './ai-settings.service';
import { AiUsageService } from './ai-usage.service';
import { TelegramChannelAdapter } from './channels/telegram.adapter';
import { McpController } from './mcp/mcp.controller';
import { QuickIntentRouterService } from './quick-answers/quick-intent-router.service';
import { StudioAgentController } from './studio-agent.controller';
import { StudioApprovalController } from './studio-approval.controller';
import { StudioToolsService } from './studio-tools.service';
import { StudioVoiceService } from './studio-voice.service';

@Module({
  imports: [PrismaModule, WoodIndustryModule, DesignLibraryModule],
  controllers: [StudioAgentController, StudioApprovalController, McpController],
  providers: [
    AgentTokenService,
    AgentAccessTokenGuard,
    StudioToolsService,
    AiSettingsService,
    AiUsageService,
    QuickIntentRouterService,
    StudioVoiceService,
    AgentRunnerService,
    TelegramChannelAdapter,
  ],
  exports: [
    AgentTokenService,
    StudioToolsService,
    AiSettingsService,
    AiUsageService,
    QuickIntentRouterService,
    StudioVoiceService,
    AgentRunnerService,
  ],
})
export class StudioAgentModule {}
