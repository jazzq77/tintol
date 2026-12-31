package com.tintol.devicecalendar

import android.content.ContentResolver
import android.database.Cursor
import android.net.Uri
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Reminders
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 폰에 동기화되어 있는 구글 캘린더를 읽는다. 반복 규칙 원문(RRULE)이 필요해 회차 목록 대신 Events 표를 그대로 넘긴다.
class DeviceCalendarModule : Module() {
  private val resolver: ContentResolver
    get() = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver

  override fun definition() = ModuleDefinition {
    Name("DeviceCalendar")

    AsyncFunction("getGoogleCalendars") {
      val columns = arrayOf(
        Calendars._ID, Calendars.CALENDAR_DISPLAY_NAME, Calendars.ACCOUNT_NAME, Calendars.CALENDAR_COLOR, Calendars.CALENDAR_ACCESS_LEVEL
      )
      query(Calendars.CONTENT_URI, columns, "${Calendars.ACCOUNT_TYPE} = ?", arrayOf("com.google")) { c ->
        mapOf(
          "id" to c.getString(0),
          "name" to (c.getString(1) ?: ""),
          "account" to (c.getString(2) ?: ""),
          "color" to c.getInt(3),
          "owned" to (c.getInt(4) >= Calendars.CAL_ACCESS_CONTRIBUTOR)
        )
      }
    }

    AsyncFunction("getEvents") { calendarId: String ->
      // 알림 표에는 캘린더 정보가 없어 전체를 읽고 일정 번호로 찾는다
      val reminders = HashMap<String, MutableList<Int>>()
      query(
        Reminders.CONTENT_URI,
        arrayOf(Reminders.EVENT_ID, Reminders.MINUTES),
        "${Reminders.METHOD} IN (?, ?)",
        arrayOf(Reminders.METHOD_DEFAULT.toString(), Reminders.METHOD_ALERT.toString())
      ) { c -> reminders.getOrPut(c.getString(0)) { mutableListOf() }.add(c.getInt(1)) }

      val columns = arrayOf(
        Events._ID, Events._SYNC_ID, Events.UID_2445, Events.TITLE, Events.DESCRIPTION, Events.EVENT_LOCATION,
        Events.DTSTART, Events.DTEND, Events.DURATION, Events.ALL_DAY, Events.EVENT_TIMEZONE,
        Events.RRULE, Events.RDATE, Events.EXDATE,
        Events.ORIGINAL_ID, Events.ORIGINAL_SYNC_ID, Events.ORIGINAL_INSTANCE_TIME, Events.STATUS, Events.DISPLAY_COLOR
      )
      query(Events.CONTENT_URI, columns, "${Events.CALENDAR_ID} = ? AND ${Events.DELETED} = 0", arrayOf(calendarId)) { c ->
        val id = c.getString(0)
        mapOf(
          "id" to id,
          "syncId" to c.getString(1),
          "uid" to c.getString(2),
          "title" to c.getString(3),
          "notes" to c.getString(4),
          "location" to c.getString(5),
          "start" to c.number(6),
          "end" to c.number(7),
          "duration" to c.getString(8),
          "allDay" to (c.getInt(9) == 1),
          "tz" to c.getString(10),
          "rrule" to c.getString(11),
          "rdate" to c.getString(12),
          "exdate" to c.getString(13),
          "originalId" to c.getString(14),
          "originalSyncId" to c.getString(15),
          "originalStart" to c.number(16),
          "cancelled" to (!c.isNull(17) && c.getInt(17) == Events.STATUS_CANCELED),
          "color" to c.getInt(18),
          "reminders" to (reminders[id] ?: emptyList<Int>())
        )
      }
    }
  }

  // 시각(ms)은 자바스크립트 숫자와 같은 Double로 넘긴다
  private fun Cursor.number(i: Int): Double? = if (isNull(i)) null else getLong(i).toDouble()

  private fun <T> query(uri: Uri, columns: Array<String>, where: String, args: Array<String>, row: (Cursor) -> T): List<T> {
    val cursor = resolver.query(uri, columns, where, args, null)
      ?: throw CodedException("ERR_CALENDAR_READ", "캘린더를 읽지 못했어요.", null)
    return cursor.use { c ->
      val out = ArrayList<T>(c.count)
      while (c.moveToNext()) out.add(row(c))
      out
    }
  }
}
