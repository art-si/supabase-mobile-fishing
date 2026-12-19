package com.diaoyouji.fishing;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FishingLocationSettings.class);
        super.onCreate(savedInstanceState);
    }
}
