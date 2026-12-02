const express = require('express');
const router = express.Router();
const TelegramController = require('../controller/c_telegram');
const AnalyticsController = require('../controller/c_analytics');

// Telegram Bot Management Routes (Protected)
router.get('/settings', TelegramController.getTelegramSettingsPage);
router.get('/config', TelegramController.getBotConfig);
router.post('/config', TelegramController.saveBotConfig);
router.delete('/config', TelegramController.deleteBotConfig);
router.post('/test', TelegramController.testBot);
router.post('/send', TelegramController.sendMessage);
router.get('/webhook', TelegramController.getWebhookInfo);
router.post('/webhook', TelegramController.setWebhook);
router.delete('/webhook', TelegramController.deleteWebhook);

// Polling Routes (for testing without webhook)
router.post('/polling/start', TelegramController.startPolling);
router.post('/polling/stop', TelegramController.stopPolling);
router.get('/polling/status', TelegramController.getPollingStatus);

// Analytics (sidebar "Analytics"; the page also holds the Daily Settlement report as its second tab)
router.get('/analytics/data', AnalyticsController.data);

// Daily Settlement Routes
router.get('/settlement', TelegramController.getDailySettlementPage);
router.get('/settlement/data', TelegramController.getDailySettlement);
router.post('/settlement/send', TelegramController.sendDailySettlement);

// KakaoTalk Routes
router.get('/kakao/config', TelegramController.getKakaoConfig);
router.get('/kakao/configs', TelegramController.getAllKakaoConfigs);
router.post('/kakao/config', TelegramController.saveKakaoConfig);
router.delete('/kakao/config', TelegramController.deleteKakaoConfig);
router.get('/kakao/login', TelegramController.kakaoLogin);
router.post('/kakao/login', TelegramController.kakaoLogin);
router.get('/kakao/callback', TelegramController.kakaoCallback);
router.post('/kakao/test', TelegramController.testKakaoTalk);
router.post('/settlement/send/kakaotalk', TelegramController.sendSettlementKakaoTalk);

module.exports = router;

