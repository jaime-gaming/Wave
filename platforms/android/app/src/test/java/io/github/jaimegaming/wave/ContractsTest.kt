package io.github.jaimegaming.wave
import org.junit.Test
import org.junit.Assert.*
class ContractsTest {
 @Test fun lrcOffsetsAndRepeatedTimestamps() { val lines=parseLrc("[offset:100]\n[00:01.25][00:03]Hello");assertEquals(2,lines.size);assertEquals(1.15,lines[0].time,.00001);assertEquals("Hello",lines[1].text) }
 @Test fun lrcBomAndInvalidOffsets() {
  val line=parseLrc("\uFEFF[offset:500]\n[00:02.00]<00:02.00>Hello").single()
  assertEquals(1.5,line.time,.00001)
  assertEquals("Hello",line.text)
  assertEquals(1.5,line.words.first().time,.00001)
  assertTrue(parseLrc("[offset:10001]\n[00:02]Hello").isEmpty())
 }
 @Test fun enhancedLyricsKeepWordTimesAndFallbackSafely() {
  val lines=parseLrc("[offset:100]\n[00:01][00:11]<00:01>Hello <00:02>world<00:03>")
  assertEquals("Hello world", lines[0].text)
  assertEquals(2, lines[0].words.size)
  assertEquals(.9, lines[0].words[0].time, .00001)
  assertEquals(1.9, lines[0].words[0].end!!, .00001)
  assertEquals(10.9, lines[1].words[0].time, .00001)
  assertTrue(parseLrc("[00:01]Plain line")[0].words.isEmpty())
  val invalid=parseLrc("[00:01]<00:00>Early<00:02>")[0]
  assertTrue(invalid.words.isEmpty())
  assertEquals("Early", invalid.text)
 }
 @Test fun listeningCountsOnlyOncePerPlaybackAndIgnoresSeeks() {
  val counter=ListeningCounter()
  val recorded=mutableListOf<Play>()
  fun sample(serial:Long, playing:Boolean, time:Double) {
   counter.sample(serial,"song",playing,time,8.0,serial * 1_000L)?.let { recorded.add(it) }
  }
  for (second in 0..7) sample(1,true,second.toDouble())
  for (second in 8..70) sample(1,true,second.toDouble())
  assertEquals("checkpoints update the same play",1,recorded.map { it.songId to it.at }.distinct().size)
  assertTrue("later listening is included", recorded.last().seconds >= 60)
  sample(1,false,70.0);sample(1,true,70.0);sample(1,true,71.0)
  assertEquals("resume does not create another play",1,recorded.map { it.songId to it.at }.distinct().size)
  for (second in 0..5) sample(2,true,second.toDouble())
  assertEquals("replaying the same song starts a new playback",2,recorded.map { it.songId to it.at }.distinct().size)
  val seeker=ListeningCounter()
  seeker.sample(1,"song",true,0.0,8.0,1_000L)
  assertNull(seeker.sample(1,"song",true,7.0,8.0,2_000L))
 }
 @Test fun recapUsesCalendarDaysWhenTheClockChanges() {
  val old = java.util.TimeZone.getDefault()
  try {
   java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("Europe/Madrid"))
   for (month in listOf(java.util.Calendar.MARCH, java.util.Calendar.OCTOBER)) {
    val calendar = java.util.Calendar.getInstance().apply { clear(); set(2026, month, if (month == java.util.Calendar.MARCH) 31 else 27, 12, 0) }
    val now = calendar.timeInMillis
    val plays = (0..6).map { offset ->
     val date = calendar.clone() as java.util.Calendar
     date.add(java.util.Calendar.DAY_OF_MONTH, -offset)
     Play("song", date.timeInMillis, 60, false)
    }
    val recap = weekRecap(plays, emptyList(), now)
    assertEquals(listOf(1,1,1,1,1,1,1), recap.days.map { it.plays })
    assertEquals(7, recap.days.map { it.at }.distinct().size)
   }
  } finally { java.util.TimeZone.setDefault(old) }
 }
 @Test fun seekingToTheEndDoesNotImplyTheSongWasEnjoyed() {
  assertTrue(dwellEngagement(3, 240.0, true) < 0)
  assertTrue(dwellEngagement(200, 240.0, true) > 1)
 }
 @Test fun positionIsPublishedTenTimesASecond() { assertFalse(shouldPublishTime(10.0,10.05,false));assertTrue(shouldPublishTime(10.0,10.1,false));assertTrue(shouldPublishTime(10.0,10.02,true)) }
 @Test fun collectionSearchIgnoresAccentsAndWordOrder() {
  assertTrue(matchesSearch("Sigur Rós", "ros sigur"))
  assertTrue(matchesSearch("The Coastal Line", "coastal"))
  assertTrue(matchesSearch("Anything", ""))
  assertFalse(matchesSearch("Northbound", "south"))
  assertFalse(matchesSearch("Northbound", "northbound extra"))
 }
 @Test fun equalPowerAndMetadata() { val gains=endingGains(.5,EndingShape.FADE);assertEquals(1.0,(gains.first*gains.first+gains.second*gains.second).toDouble(),.00001);assertEquals("beyonce",canonical("Beyoncé")) }
 @Test fun mixEndingsFollowTheDetectedOutgoingTail() {
  val fade=Song("fade","Fade","Artist","Album","fade.wav","/tmp/fade.wav",200.0,lyrics="[02:50.00]Last line",bpm=120.0)
  val echo=Song("echo","Echo","Artist","Album","echo.wav","/tmp/echo.wav",200.0,lyrics="[03:16.00]Last line",bpm=120.0)
  assertEquals(EndingShape.FADE,detectEnding(fade))
  assertEquals(EndingShape.ECHO_CUT,detectEnding(echo))
  assertEquals(1.0,endingCut(EndingShape.FADE),.00001)
  assertEquals(1.0,endingCut(EndingShape.ECHO_CUT),.00001)
  assertTrue(endingGains(.74,EndingShape.ECHO_CUT).first>0f)
  assertTrue(endingGains(.75,EndingShape.ECHO_CUT).first>0f)
  assertEquals(0f,endingGains(1.0,EndingShape.ECHO_CUT).first,.00001f)
 }
 @Test fun handoverArrivesEarlyAndHolds() {
  val early=handoverGains(.25);val late=handoverGains(.75)
  assertEquals(1.0,(early.first*early.first+early.second*early.second).toDouble(),.0001)
  assertTrue("incoming is already audible a quarter in",early.second>.6)
  assertTrue("the outgoing song keeps leaving through the middle",handoverGains(.5).first>handoverGains(.75).first)
  assertTrue("the outgoing song leaves at the end",late.first<.6&&late.second>.8)
 }
 @Test fun blendWindowMatchesTheWebClient() {


  assertEquals(21.6,automaticBlendSeconds(180.0,180.0),.0001)
  assertEquals(12.0,automaticBlendSeconds(60.0,180.0),.0001)
  assertEquals(24.0,automaticBlendSeconds(400.0,400.0),.0001)
  assertEquals(2.0,automaticBlendSeconds(8.0,8.0),.0001)
  assertEquals(0.0,automaticBlendSeconds(Double.NaN,90.0),.0001)
  assertEquals(0.0,automaticBlendSeconds(0.0,90.0),.0001)
 }
}
