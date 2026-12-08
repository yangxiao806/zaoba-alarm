package com.zaoba.alarm;

final class VisionModel {
    static final int GLM_THINKING = 0;
    static final int GLM_FLASH = 1;
    static final int QWEN = 2;
    static final int DEEPSEEK = 3;

    private static final String BIGMODEL_KEY = "bigmodel_api_key";
    private static final String BIGMODEL_API = "https://open.bigmodel.cn/api/paas/v4/chat/completions";
    private static final String BIGMODEL_PORTAL = "https://bigmodel.cn/usercenter/proj-mgmt/apikeys";

    final int option;
    final String name;
    final String provider;
    final String preference;
    final String endpoint;
    final String portal;

    private VisionModel(int option, String name, String provider, String preference, String endpoint, String portal) {
        this.option = option;
        this.name = name;
        this.provider = provider;
        this.preference = preference;
        this.endpoint = endpoint;
        this.portal = portal;
    }

    static VisionModel fromOption(int option) {
        if (option == GLM_FLASH) {
            return new VisionModel(option, "glm-4.6v-flash", "智谱", BIGMODEL_KEY, BIGMODEL_API, BIGMODEL_PORTAL);
        }
        if (option == QWEN) {
            return new VisionModel(option, "Qwen/Qwen3.5-4B", "硅基流动", "siliconflow_api_key",
                "https://api.siliconflow.cn/v1/chat/completions", "https://cloud.siliconflow.cn/account/ak");
        }
        if (option == DEEPSEEK) {
            return new VisionModel(option, "deepseek-flash", "DeepSeek", "deepseek_api_key",
                "https://api.deepseek.com/chat/completions", "https://platform.deepseek.com/api_keys");
        }
        return new VisionModel(GLM_THINKING, "glm-4.1v-thinking-flash", "智谱", BIGMODEL_KEY, BIGMODEL_API, BIGMODEL_PORTAL);
    }
}
