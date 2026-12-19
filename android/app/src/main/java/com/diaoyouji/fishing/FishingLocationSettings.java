package com.diaoyouji.fishing;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FishingLocationSettings")
public class FishingLocationSettings extends Plugin {
    @PluginMethod
    public void open(PluginCall call) {
        String target = call.getString("target");
        Intent intent;
        if ("service-off".equals(target)) {
            intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        } else if ("denied".equals(target)) {
            Uri app = Uri.fromParts("package", getContext().getPackageName(), null);
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
        } else {
            call.reject("Unknown location setting");
            return;
        }
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException error) {
            call.reject("Location settings unavailable", error);
        }
    }
}
