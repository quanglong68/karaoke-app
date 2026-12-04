package com.karaoke.backend.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Data
@Configuration
@ConfigurationProperties(prefix = "sepay")
public class SepayProperties {
    private String apiKey = "";
    private String bankId = "MB";
    private String bankName = "MBBank";
    private String accountNumber = "";
    private String accountName = "";
    private String qrTemplate = "compact2";

    public boolean isConfigured() {
        return accountNumber != null && !accountNumber.isBlank()
                && accountName != null && !accountName.isBlank();
    }
}
