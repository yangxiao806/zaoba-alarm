package com.zaoba.alarm;

import java.util.function.Consumer;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

public final class WeatherJob extends JobService {
    private static final int ID = 117;
    private JobParameters active;

    static void schedule(Context context) {
        JobScheduler scheduler = (JobScheduler) context.getSystemService("jobscheduler");
        try {
            if (scheduler.getPendingJob(ID) != null) return;
            JobInfo job = new JobInfo.Builder(ID, new ComponentName(context, WeatherJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(12L * 60L * 60L * 1000L).setPersisted(true).build();
            scheduler.schedule(job);
        } catch (RuntimeException unavailable) {
            // Opening the weather card or ringing an alarm also refreshes the forecast.
        }
    }

    @Override public boolean onStartJob(final JobParameters job) {
        active = job;
        Weather.refresh(this, false, new Consumer<Boolean>() {
            @Override public void accept(Boolean ok) {
                complete(job);
            }
        });
        return true;
    }

    private void complete(JobParameters job) {
        if (active == job) {
            active = null;
            jobFinished(job, false);
        }
    }

    @Override public boolean onStopJob(JobParameters job) {
        active = null;
        return true;
    }
}
