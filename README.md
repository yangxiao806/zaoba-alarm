# 早八闹钟 · Zaoba Alarm

早八闹钟是一款为学生设计的 Android 课表闹钟。它根据当天第一节课的时间自动计算起床时间，能处理单双周、临时停课和不同周的教室变化。手动录入、课表和响铃均可离线使用。

## 功能

- **按课表响铃** · 按有课日、早自习或无早课规则计算时间。支持指定时间的排程检查、锁屏响铃和系统闹钟备份。
- **每周课表** · 查看教室和上下课时间。一门课按连续两个课时显示。可以手动同步到后续周，也可以单独清空某周。
- **课外提醒** · 社团或活动可另设时间、地点和提前量。
- **截图导入** · 可将课表截图交给用户选定的视觉模型，核对课程、节次、教室和课外项目后导入指定周。内置虚构示例可以离线试用。
- **天气和场景** · 可选城市天气及闹钟天气通知，课表页有可离线体验的互动水面和瓶中场景。

## 快速上手

1. 在「设置」确认教学周和提前量。
2. 在「课表」手动添加课程，或在「截图导入」里点击「试用虚构课表」。
3. 打开闹钟开关，按提示设置准时响铃、通知和锁屏权限，再用「10 秒后试响」确认本机可用。系统或厂商的后台限制会影响实际唤醒。

更多操作见[使用指南](docs/user-guide.md)。

## 构建

最低支持 Android 9（API 28）。开发环境使用 JDK 17、Gradle 8.9、Android SDK Platform 35 和 AGP 8.7.3。

用 Android Studio 打开仓库根目录，完成 Gradle 同步后运行 `app`，或在项目根目录执行：

```sh
gradle assembleDebug
```

调试包输出到 `app/build/outputs/apk/debug/app-debug.apk`。首次构建需要联网获取 Android 工具和 Gradle 依赖。旧版 App 和新构建的签名不同时，Android 会拒绝覆盖安装。卸载旧版会清除其本地课表，请先保存需要的记录。

若只想在浏览器预览页面，可从项目根目录运行下列命令，然后打开 `http://localhost:8000`。系统闹钟、锁屏和截图识别依赖 Android 原生接口。

```sh
python3 -m http.server 8000 --directory app/src/main/assets
```

## 数据和网络

课表、活动、设置和识图密钥保存在应用本地。只有用户点击识别后，所选截图才会发送给当前选中的识别服务。识别结果可在保存前编辑。天气使用用户选择的城市或区县，不读取设备定位。天气查询将城市搜索词或站点编码发给中国天气网。

## 反馈与贡献

欢迎通过 Issues 提交问题，也欢迎 PR。报告闹钟问题时，可以附上设备型号、Android 版本、响铃权限状态、预定和实际响铃时间，以及是否锁屏或重启过。课表问题可用虚构课程和教室复现。

| 功能 | 源码 |
| --- | --- |
| 周次、课程和闹钟计划 | [schedule.js](app/src/main/assets/schedule.js) |
| 截图识别接入、结果校验 | [TimetableVision.java](app/src/main/java/com/zaoba/alarm/TimetableVision.java) · [vision-data.js](app/src/main/assets/vision-data.js) |
| Android 定时与响铃 | [Alarms.java](app/src/main/java/com/zaoba/alarm/Alarms.java) · [RingService.java](app/src/main/java/com/zaoba/alarm/RingService.java) |

## 许可

项目使用 [MIT License](LICENSE)。随附的天气站点索引保留[来源和原许可声明](app/src/main/assets/weather-cities-notice.txt)。天气服务和视觉模型的使用受各服务商条款约束。
