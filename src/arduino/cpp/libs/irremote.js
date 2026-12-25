// The receiving half of IRremote 4.7.1, by Ken Shirriff, Rafi Khan, Armin Joachimsmeyer and others.
// This is the library's own C++ code, without its comments, for signals of the NEC kind: the remote
// of the simulator sends those. What was changed for the simulator has _sim in its name, and what the
// timer of a real board does is in ../../ir.js.
//
// MIT License
//
// (c) Copyright 2009 Ken Shirriff http://www.righto.com
// (c) Copyright 2016 Rafi Khan
// (c) Copyright 2020-2022 Armin Joachimsmeyer et al.
//
//     http://www.opensource.org/licenses/mit-license.php
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

export const IRREMOTE = String.raw`#define VERSION_IRREMOTE "4.7.1"
#define VERSION_IRREMOTE_MAJOR 4
#define VERSION_IRREMOTE_MINOR 7
#define VERSION_IRREMOTE_PATCH 1
#define VERSION_HEX_VALUE(major, minor, patch) ((major << 16) | (minor << 8) | (patch))
#define VERSION_IRREMOTE_HEX VERSION_HEX_VALUE(VERSION_IRREMOTE_MAJOR, VERSION_IRREMOTE_MINOR, VERSION_IRREMOTE_PATCH)
#if defined(DECODE_PANASONIC)
#define DECODE_KASEIKYO
#endif
#if !defined(NO_DECODER)
#  if (!(defined(DECODE_DENON) || defined(DECODE_JVC) || defined(DECODE_KASEIKYO) \
|| defined(DECODE_PANASONIC) || defined(DECODE_LG) || defined(DECODE_NEC) || defined(DECODE_ONKYO) || defined(DECODE_SAMSUNG) \
|| defined(DECODE_SONY) || defined(DECODE_RC5) || defined(DECODE_RC6) \
|| defined(DECODE_DISTANCE_WIDTH) || defined(DECODE_HASH) || defined(DECODE_BOSEWAVE) \
|| defined(DECODE_LEGO_PF) || defined(DECODE_MAGIQUEST) || defined(DECODE_WHYNTER) || defined(DECODE_MARANTZ) || defined(DECODE_FAST) \
|| defined(DECODE_OPENLASIR)))
#define DECODE_DENON
#define DECODE_JVC
#define DECODE_KASEIKYO
#define DECODE_LG
#define DECODE_NEC
#define DECODE_SAMSUNG
#define DECODE_SONY
#define DECODE_RC5
#define DECODE_RC6
#    if !defined(EXCLUDE_EXOTIC_PROTOCOLS)
#define DECODE_BOSEWAVE
#define DECODE_FAST
#define DECODE_LEGO_PF
#define DECODE_MAGIQUEST
#define DECODE_MARANTZ
#define DECODE_OPENLASIR
#define DECODE_WHYNTER
#    endif
#    if !defined(EXCLUDE_UNIVERSAL_PROTOCOLS)
#define DECODE_DISTANCE_WIDTH
#define DECODE_HASH
#    endif
#  endif
#endif
typedef enum { UNKNOWN = 0, PULSE_WIDTH, PULSE_DISTANCE, APPLE, DENON, JVC, LG, NEC, NEC2, ONKYO, PANASONIC, KASEIKYO, KASEIKYO_DENON, KASEIKYO_SHARP, KASEIKYO_JVC, KASEIKYO_MITSUBISHI, RC5, RC6, RC6A, SAMSUNG, SAMSUNGLG, SAMSUNG48, SHARP, SONY, BANG_OLUFSEN, BOSEWAVE, LEGO_PF, MAGIQUEST, WHYNTER, MARANTZ, FAST, OPENLASIR, OTHER } decode_type_t;
struct DistanceWidthTimingInfoStruct {
  uint16_t HeaderMarkMicros;
  uint16_t HeaderSpaceMicros;
  uint16_t OneMarkMicros;
  uint16_t OneSpaceMicros;
  uint16_t ZeroMarkMicros;
  uint16_t ZeroSpaceMicros;
};
#define IRDATA_FLAGS_EMPTY 0x00
#define IRDATA_FLAGS_IS_REPEAT 0x01
#define IRDATA_FLAGS_IS_AUTO_REPEAT 0x02
#define IRDATA_FLAGS_PARITY_FAILED 0x04
#define IRDATA_FLAGS_TOGGLE_BIT 0x08
#define IRDATA_TOGGLE_BIT_MASK 0x08
#define IRDATA_FLAGS_EXTRA_INFO 0x10
#define IRDATA_FLAGS_IS_PROTOCOL_WITH_DIFFERENT_REPEAT 0x20
#define IRDATA_FLAGS_WAS_OVERFLOW 0x40
#define IRDATA_FLAGS_IS_MSB_FIRST 0x80
#define IRDATA_FLAGS_IS_LSB_FIRST 0x00
#define IRDATA_FLAGS_LSB_MSB_FIRST_MASK IRDATA_FLAGS_IS_MSB_FIRST
#if !defined(STR_HELPER) && !defined(STR)
#define STR_HELPER(x) #x
#define STR(x) STR_HELPER(x)
#endif
#if !defined(MARK_EXCESS_MICROS)
#define MARK_EXCESS_MICROS 20
#endif
#if !defined(RECORD_GAP_MICROS)
#define RECORD_GAP_MICROS 8000
#endif
#define MICROS_PER_TICK 50
#define RECORD_GAP_TICKS (RECORD_GAP_MICROS / MICROS_PER_TICK)
#if !defined(RECORD_GAP_MICROS_WARNING_THRESHOLD)
#define RECORD_GAP_MICROS_WARNING_THRESHOLD 15000
#endif
#define MICROS_IN_ONE_SECOND 1000000L
#define MICROS_IN_ONE_MILLI 1000U
#define RAWBUF 101
#define REPEAT 0xFFFFFFFF
#define USECPERTICK MICROS_PER_TICK
#define MARK_EXCESS MARK_EXCESS_MICROS
#define SPACE 0
#define MARK 1
#if !defined(RAW_BUFFER_LENGTH)
#  ifdef __AVR__
#define RAW_BUFFER_LENGTH 200
#  else
#define RAW_BUFFER_LENGTH 750
#  endif
#endif
#if RAW_BUFFER_LENGTH % 2 == 1
#error RAW_BUFFER_LENGTH must be even, since the array consists of space / mark pairs.
#endif
#if RAW_BUFFER_LENGTH <= 254
typedef uint_fast8_t IRRawlenType;
#else
typedef unsigned int IRRawlenType;
#endif
#if !defined(USE_16_BIT_TIMING_BUFFER)
typedef uint8_t IRRawbufType;
#else
typedef uint16_t IRRawbufType;
#endif
#define IR_REC_STATE_IDLE 0
#define IR_REC_STATE_MARK 1
#define IR_REC_STATE_SPACE 2
#define IR_REC_STATE_STOP 3
struct irparams_struct {
  volatile uint8_t StateForISR;
  uint_fast8_t IRReceivePin;
#if defined(__AVR__)
  uint8_t _simPort[3];
#endif
  volatile unsigned int TickCounterForISR;
  void (*ReceiveCompleteCallbackFunction)(void);
#if defined(DECODE_RC5) || defined(DECODE_RC6) || defined(DECODE_MARANTZ)
  uint_fast8_t RawbuffOffsetForNextBiphaseLevel;
  uint16_t NumberOfTimingIntervalsInCurrentInterval;
  uint_fast8_t AlreadyUsedTimingIntervalsOfCurrentInterval;
  uint16_t BiphaseTimeUnit;
#endif
  bool OverflowFlag;
  IRRawlenType rawlen;
  uint16_t initialGapTicks;
  IRRawbufType rawbuf[RAW_BUFFER_LENGTH];
};
#ifdef __AVR__
typedef uint32_t IRDecodedRawDataType;
#define BITS_IN_DECODED_RAW_DATA_TYPE 32
#else
typedef uint64_t IRDecodedRawDataType;
#define BITS_IN_DECODED_RAW_DATA_TYPE 64
#endif
typedef IRDecodedRawDataType IRRawDataType;
#define DECODED_RAW_DATA_ARRAY_SIZE ((((RAW_BUFFER_LENGTH - 2) - 1) / (2 * BITS_IN_DECODED_RAW_DATA_TYPE)) + 1)
struct IRData {
  decode_type_t protocol;
  uint16_t address;
  uint16_t command;
  uint16_t extra;
  IRDecodedRawDataType decodedRawData;
#if defined(DECODE_DISTANCE_WIDTH)
  DistanceWidthTimingInfoStruct DistanceWidthTimingInfo;
  IRDecodedRawDataType decodedRawDataArray[DECODED_RAW_DATA_ARRAY_SIZE];
#endif
  uint16_t numberOfBits;
  uint8_t flags;
  IRRawlenType rawlen;
  uint16_t initialGapTicks;
};
struct decode_results {
  decode_type_t decode_type;
  uint16_t address;
  uint32_t value;
  uint8_t bits;
  uint16_t magnitude;
  bool isRepeat;
  uint16_t *rawbuf;
  uint_fast8_t rawlen;
  bool overflow;
};
union LongUnion {
  struct { uint8_t LowByte; uint8_t MidLowByte; uint8_t MidHighByte; uint8_t HighByte; } UByte;
  struct { uint16_t LowWord; uint16_t HighWord; } UWord;
  uint8_t UBytes[4];
  uint32_t ULong;
};
#define USE_DEFAULT_FEEDBACK_LED_PIN 0xFF
#define DISABLE_LED_FEEDBACK false
#define ENABLE_LED_FEEDBACK true
unsigned long sMicrosAtLastStopTimer = 0;
class IRrecv {
public:
  IRrecv() { setReceivePin(0); }
  IRrecv(uint_fast8_t aReceivePin) { setReceivePin(aReceivePin); }
  IRrecv(uint_fast8_t aReceivePin, uint_fast8_t aFeedbackLEDPin);
  void begin(uint_fast8_t aReceivePin, bool aEnableLEDFeedback = false, uint_fast8_t aFeedbackLEDPin = USE_DEFAULT_FEEDBACK_LED_PIN);
  void setReceivePin(uint_fast8_t aReceivePinNumber) {
    irparams.IRReceivePin = aReceivePinNumber;
    pinMode(aReceivePinNumber, INPUT);
  }
  void registerReceiveCompleteCallback(void (*aReceiveCompleteCallbackFunction)(void)) { irparams.ReceiveCompleteCallbackFunction = aReceiveCompleteCallbackFunction; }
  void start();
  void enableIRIn() { start(); }
  void restartTimer();
  void restartTimer(uint32_t aMicrosecondsToAddToGapCounter) { restartTimerWithTicksToAdd(aMicrosecondsToAddToGapCounter / MICROS_PER_TICK); }
  void restartTimerWithTicksToAdd(uint16_t aTicksToAddToGapCounter);
  void restartAfterSend() {}
  bool available() { return irparams.StateForISR == IR_REC_STATE_STOP; }
  IRData *read();
  void stop() { _simIrOff(&irparams); }
  void stopTimer() {
    stop();
    sMicrosAtLastStopTimer = micros();
  }
  void disableIRIn() { stop(); }
  void end() { stop(); }
  bool isIdle() { return irparams.StateForISR == IR_REC_STATE_IDLE || available(); }
  bool decode();
  bool decode(decode_results *aResults);
  void resume() {
    if (irparams.StateForISR == IR_REC_STATE_STOP) irparams.StateForISR = IR_REC_STATE_IDLE;
  }
  void blink13(uint8_t aEnableLEDFeedback);
  const __FlashStringHelper *getProtocolString();
  static void printActiveIRProtocols(Print *aSerial);
  void printIRResultMinimal(Print *aSerial);
  bool printIRResultShort(Print *aSerial, bool aCheckForRecordGapsMicros = true);
  bool printIRResultShort(Print *aSerial, bool aPrintRepeatGap, bool aCheckForRecordGapsMicros) { return printIRResultShort(aSerial, aCheckForRecordGapsMicros); }
  void printIRDuration(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks);
  void printIRResultRawFormatted(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks = true);
  void printIRResultAsCVariables(Print *aSerial);
  void printIRSendUsage(Print *aSerial);
  void printIRResultAsCArray(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks = true, bool aDoCompensate = true);
  void compensateAndPrintIRResultAsCArray(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks = true) { printIRResultAsCArray(aSerial, aOutputMicrosecondsInsteadOfTicks, true); }
  void compensateAndPrintIRResultAsPronto(Print *aSerial, uint16_t frequency = 38000U);
  void compensateAndStoreIRResultInArray(uint8_t *aArrayPtr);
  uint32_t getTotalDurationOfRawData();
  bool checkForRecordGapsMicros(Print *aSerial);
  bool decodeNEC();
  bool decodeHash();
  void initDecodedIRData();
  uint_fast8_t compare(uint16_t oldval, uint16_t newval);
  void checkForRepeatSpaceTicksAndSetFlag(uint16_t aMaximumRepeatSpaceTicks);
  irparams_struct irparams;
  IRData decodedIRData;
  decode_type_t lastDecodedProtocol;
  uint16_t lastDecodedAddress;
  uint16_t lastDecodedCommand;
#if defined(DECODE_DISTANCE_WIDTH)
  IRDecodedRawDataType lastDecodedRawData;
#endif
  uint8_t repeatCount;
};
IRrecv IrReceiver;
const char string_Unknown[] PROGMEM = "UNKNOWN";
const char string_PulseWidth[] PROGMEM = "PulseWidth";
const char string_PulseDistance[] PROGMEM = "PulseDistance";
const char string_Apple[] PROGMEM = "Apple";
const char string_Denon[] PROGMEM = "Denon";
const char string_JVC[] PROGMEM = "JVC";
const char string_LG[] PROGMEM = "LG";
const char string_NEC[] PROGMEM = "NEC";
const char string_NEC2[] PROGMEM = "NEC2";
const char string_Onkyo[] PROGMEM = "Onkyo";
const char string_Panasonic[] PROGMEM = "Panasonic";
const char string_Kaseikyo[] PROGMEM = "Kaseikyo";
const char string_Kaseikyo_Denon[] PROGMEM = "Kaseikyo_Denon";
const char string_Kaseikyo_Sharp[] PROGMEM = "Kaseikyo_Sharp";
const char string_Kaseikyo_JVC[] PROGMEM = "Kaseikyo_JVC";
const char string_Kaseikyo_Mitsubishi[] PROGMEM = "Kaseikyo_Mitsubishi";
const char string_RC5[] PROGMEM = "RC5";
const char string_RC6[] PROGMEM = "RC6";
const char string_RC6A[] PROGMEM = "RC6A";
const char string_Samsung[] PROGMEM = "Samsung";
const char string_SamsungLG[] PROGMEM = "SamsungLG";
const char string_Samsung48[] PROGMEM = "Samsung48";
const char string_Sharp[] PROGMEM = "Sharp";
const char string_Sony[] PROGMEM = "Sony";
const char string_BangOlufsen[] PROGMEM = "Bang&Olufsen";
const char string_BoseWave[] PROGMEM = "BoseWave";
const char string_Lego[] PROGMEM = "Lego";
const char string_MagiQuest[] PROGMEM = "MagiQuest";
const char string_Whynter[] PROGMEM = "Whynter";
const char string_Marantz[] PROGMEM = "Marantz";
const char string_FAST[] PROGMEM = "FAST";
const char string_OpenLASIR[] PROGMEM = "OpenLASIR";
const char string_Other[] PROGMEM = "OTHER";
const char *const ProtocolNames[]
PROGMEM = { string_Unknown, string_PulseWidth, string_PulseDistance, string_Apple, string_Denon, string_JVC, string_LG, string_NEC, string_NEC2, string_Onkyo, string_Panasonic, string_Kaseikyo, string_Kaseikyo_Denon, string_Kaseikyo_Sharp, string_Kaseikyo_JVC, string_Kaseikyo_Mitsubishi, string_RC5, string_RC6, string_RC6A, string_Samsung, string_SamsungLG, string_Samsung48, string_Sharp, string_Sony
#if !defined(EXCLUDE_EXOTIC_PROTOCOLS)
  , string_BangOlufsen, string_BoseWave, string_Lego, string_MagiQuest, string_Whynter, string_Marantz, string_FAST, string_OpenLASIR, string_Other
#endif
};
const __FlashStringHelper *getProtocolString(decode_type_t aProtocol) {
  return (const __FlashStringHelper *)ProtocolNames[aProtocol];
}
const __FlashStringHelper *IRrecv::getProtocolString() {
  return ::getProtocolString(decodedIRData.protocol);
}
struct FeedbackLEDControlStruct {
  uint8_t FeedbackLEDPin = USE_DEFAULT_FEEDBACK_LED_PIN;
  bool LedFeedbackEnabled;
};
struct FeedbackLEDControlStruct FeedbackLEDControl;
void setLEDFeedbackPin(uint8_t aFeedbackLEDPin) {
  FeedbackLEDControl.FeedbackLEDPin = aFeedbackLEDPin;
  pinMode(aFeedbackLEDPin == USE_DEFAULT_FEEDBACK_LED_PIN ? LED_BUILTIN : aFeedbackLEDPin, OUTPUT);
  setLEDFeedback(FeedbackLEDControl.LedFeedbackEnabled);
}
void setLEDFeedback(bool aEnableLEDFeedback) {
  FeedbackLEDControl.LedFeedbackEnabled = aEnableLEDFeedback;
  uint8_t _simPin = FeedbackLEDControl.FeedbackLEDPin;
  _simIrLed(!aEnableLEDFeedback ? -1 : _simPin == USE_DEFAULT_FEEDBACK_LED_PIN ? LED_BUILTIN : _simPin);
}
void enableLEDFeedback() { setLEDFeedback(ENABLE_LED_FEEDBACK); }
void disableLEDFeedback() { setLEDFeedback(DISABLE_LED_FEEDBACK); }
#define enableLEDFeedbackForReceive enableLEDFeedback
#define disableLEDFeedbackForReceive disableLEDFeedback
void setBlinkPin(uint8_t aBlinkPin) { setLEDFeedbackPin(aBlinkPin); }
void IRrecv::blink13(uint8_t aEnableLEDFeedback) { setLEDFeedback(aEnableLEDFeedback); }
uint8_t _simSender[25];
IRrecv::IRrecv(uint_fast8_t aReceivePin, uint_fast8_t aFeedbackLEDPin) {
  setReceivePin(aReceivePin);
  setLEDFeedbackPin(aFeedbackLEDPin);
}
void IRrecv::begin(uint_fast8_t aReceivePin, bool aEnableLEDFeedback, uint_fast8_t aFeedbackLEDPin) {
  _simSender[0] = 1;
  setReceivePin(aReceivePin);
  setLEDFeedback(aEnableLEDFeedback);
  setLEDFeedbackPin(aFeedbackLEDPin);
  start();
}
void IRrecv::restartTimerWithTicksToAdd(uint16_t aTicksToAddToGapCounter) {
  _simIrOn(&irparams, irparams.IRReceivePin, RECORD_GAP_TICKS, RAW_BUFFER_LENGTH, aTicksToAddToGapCounter, this != &IrReceiver);
}
void IRrecv::restartTimer() {
  uint16_t _simTicks = sMicrosAtLastStopTimer == 0 ? 0 : (micros() - sMicrosAtLastStopTimer) / MICROS_PER_TICK;
  sMicrosAtLastStopTimer = 0;
  restartTimerWithTicksToAdd(_simTicks);
}
void IRrecv::start() {
  resume();
  restartTimerWithTicksToAdd(0);
}
IRData *IRrecv::read() {
  return decode() ? &decodedIRData : nullptr;
}
bool IRrecv::decode() {
  if (irparams.StateForISR != IR_REC_STATE_STOP) return false;
  _simIrSeen(&irparams);
  initDecodedIRData();
  if (decodedIRData.flags & IRDATA_FLAGS_WAS_OVERFLOW) return true;
#if defined(DECODE_NEC) || defined(DECODE_ONKYO)
  if (decodeNEC()) return true;
#endif
#if defined(DECODE_HASH)
  if (decodeHash()) return true;
#endif
  return true;
}
void IRrecv::initDecodedIRData() {
  decodedIRData.initialGapTicks = irparams.initialGapTicks;
  decodedIRData.rawlen = irparams.rawlen;
  if (irparams.OverflowFlag) {
    decodedIRData.flags = IRDATA_FLAGS_WAS_OVERFLOW;
  } else {
    decodedIRData.flags = IRDATA_FLAGS_EMPTY;
    lastDecodedProtocol = decodedIRData.protocol;
    lastDecodedCommand = decodedIRData.command;
    lastDecodedAddress = decodedIRData.address;
  }
  decodedIRData.protocol = UNKNOWN;
  decodedIRData.command = 0;
  decodedIRData.address = 0;
  decodedIRData.decodedRawData = 0;
  decodedIRData.numberOfBits = 0;
}
bool matchTicks(uint16_t aMeasuredTicks, uint16_t aMatchValueMicros) {
  uint16_t tMeasuredMicros = aMeasuredTicks * MICROS_PER_TICK;
  uint16_t tMatchValueMicrosQuarter = aMatchValueMicros / 4;
  return tMeasuredMicros >= tMatchValueMicrosQuarter * 3 && tMeasuredMicros <= tMatchValueMicrosQuarter * 5;
}
bool matchTicks(uint16_t aMeasuredTicks, uint16_t aMatchValueMicros, int16_t aCompensationMicrosForTicks) {
  uint16_t tMeasuredMicros = (aMeasuredTicks * MICROS_PER_TICK) + aCompensationMicrosForTicks;
  uint16_t tMatchValueMicrosQuarter = aMatchValueMicros / 4;
  return tMeasuredMicros > tMatchValueMicrosQuarter * 3 && tMeasuredMicros <= tMatchValueMicrosQuarter * 5;
}
bool matchMark(uint16_t aMeasuredTicks, uint16_t aMatchValueMicros) { return matchTicks(aMeasuredTicks, aMatchValueMicros, -MARK_EXCESS_MICROS); }
bool matchSpace(uint16_t aMeasuredTicks, uint16_t aMatchValueMicros) { return matchTicks(aMeasuredTicks, aMatchValueMicros, MARK_EXCESS_MICROS); }
bool MATCH_MARK(uint16_t measured_ticks, uint16_t desired_us) { return matchMark(measured_ticks, desired_us); }
bool MATCH_SPACE(uint16_t measured_ticks, uint16_t desired_us) { return matchSpace(measured_ticks, desired_us); }
int getMarkExcessMicros() { return MARK_EXCESS_MICROS; }
#define NEC_BITS 32
#define NEC_UNIT 560
#define NEC_HEADER_MARK (16 * NEC_UNIT)
#define NEC_HEADER_SPACE (8 * NEC_UNIT)
#define NEC_BIT_MARK NEC_UNIT
#define NEC_ONE_SPACE (3 * NEC_UNIT)
#define NEC_REPEAT_HEADER_SPACE (4 * NEC_UNIT)
#define NEC_MINIMAL_DURATION 49900
#define NEC_REPEAT_PERIOD 110000
#define NEC_MAXIMUM_REPEAT_DISTANCE (NEC_REPEAT_PERIOD - NEC_MINIMAL_DURATION + 10000)
#define APPLE_ADDRESS 0x87EE
bool IRrecv::decodeNEC() {
  if (!(decodedIRData.rawlen == ((2 * NEC_BITS) + 4) || (decodedIRData.rawlen == 4))) {
    return false;
  }
  if (!matchMark(irparams.rawbuf[1], NEC_HEADER_MARK)) {
    return false;
  }
  if (decodedIRData.rawlen == 4) {
    if (matchSpace(irparams.rawbuf[2], NEC_REPEAT_HEADER_SPACE)
        && matchMark(irparams.rawbuf[3], NEC_BIT_MARK)) {
      decodedIRData.flags = IRDATA_FLAGS_IS_REPEAT | IRDATA_FLAGS_IS_LSB_FIRST;
      decodedIRData.address = lastDecodedAddress;
      decodedIRData.command = lastDecodedCommand;
      decodedIRData.protocol = lastDecodedProtocol;
      return true;
    }
    return false;
  }
  if (!matchSpace(irparams.rawbuf[2], NEC_HEADER_SPACE)) {
    return false;
  }
  IRDecodedRawDataType tDecodedData = 0;
  IRDecodedRawDataType tMask = 1UL;
  for (uint_fast8_t i = 0; i < NEC_BITS; i++) {
    if (matchSpace(irparams.rawbuf[4 + 2 * i], NEC_ONE_SPACE)) tDecodedData |= tMask;
    tMask <<= 1;
  }
  decodedIRData.decodedRawData = tDecodedData;
  LongUnion tValue;
  tValue.ULong = decodedIRData.decodedRawData;
  decodedIRData.command = tValue.UByte.MidHighByte;
#if defined(DECODE_ONKYO)
  decodedIRData.address = tValue.UWord.LowWord;
  decodedIRData.protocol = ONKYO;
  decodedIRData.command = tValue.UWord.HighWord;
#else
  if (tValue.UWord.LowWord == APPLE_ADDRESS) {
    decodedIRData.protocol = APPLE;
    decodedIRData.address = tValue.UByte.HighByte;
  } else {
    if (tValue.UByte.LowByte == (uint8_t)(~tValue.UByte.MidLowByte)) {
      decodedIRData.address = tValue.UByte.LowByte;
    } else {
      decodedIRData.address = tValue.UWord.LowWord;
    }
    if (tValue.UByte.MidHighByte == (uint8_t)(~tValue.UByte.HighByte)) {
      decodedIRData.protocol = NEC;
    } else {
      decodedIRData.protocol = ONKYO;
      decodedIRData.command = tValue.UWord.HighWord;
    }
  }
#endif
  decodedIRData.numberOfBits = NEC_BITS;
  checkForRepeatSpaceTicksAndSetFlag(NEC_MAXIMUM_REPEAT_DISTANCE / MICROS_PER_TICK);
  if (decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) {
    decodedIRData.protocol = NEC2;
    decodedIRData.flags |= IRDATA_FLAGS_IS_PROTOCOL_WITH_DIFFERENT_REPEAT;
  }
  return true;
}
void IRrecv::checkForRepeatSpaceTicksAndSetFlag(uint16_t aMaximumRepeatSpaceTicks) {
  if (decodedIRData.initialGapTicks < aMaximumRepeatSpaceTicks
#if defined(ENABLE_COMPLETE_REPEAT_CHECK)
        && decodedIRData.address == lastDecodedAddress && decodedIRData.command == lastDecodedCommand
#endif
      ) {
    decodedIRData.flags |= IRDATA_FLAGS_IS_REPEAT;
  }
}
#define FNV_PRIME_32 16777619
#define FNV_BASIS_32 2166136261
uint_fast8_t IRrecv::compare(uint16_t oldval, uint16_t newval) {
  if (newval * 10 < oldval * 8) {
    return 0;
  }
  if (oldval * 10 < newval * 8) {
    return 2;
  }
  return 1;
}
bool IRrecv::decodeHash() {
  unsigned long hash = FNV_BASIS_32;
  if (decodedIRData.rawlen < 6) {
    return false;
  }
  for (IRRawlenType i = 1; (i + 2) < decodedIRData.rawlen; i++) {
    uint_fast8_t value = compare(irparams.rawbuf[i], irparams.rawbuf[i + 2]);
    hash = (hash * FNV_PRIME_32) ^ value;
  }
  decodedIRData.decodedRawData = hash;
  decodedIRData.numberOfBits = 32;
  decodedIRData.protocol = UNKNOWN;
  return true;
}
uint8_t bitreverseOneByte(uint8_t aValue) {
  aValue = (aValue >> 4) | (aValue << 4);
  aValue = ((aValue & 0xcc) >> 2) | ((aValue & 0x33) << 2);
  aValue = ((aValue & 0xaa) >> 1) | ((aValue & 0x55) << 1);
  return aValue;
}
uint32_t bitreverse32Bit(uint32_t aInput) {
  LongUnion tValue;
  tValue.UByte.HighByte = bitreverseOneByte(aInput);
  tValue.UByte.MidHighByte = bitreverseOneByte(aInput >> 8);
  tValue.UByte.MidLowByte = bitreverseOneByte(aInput >> 16);
  tValue.UByte.LowByte = bitreverseOneByte(aInput >> 24);
  return tValue.ULong;
}
bool IRrecv::checkForRecordGapsMicros(Print *aSerial) {
  if (decodedIRData.protocol <= PULSE_DISTANCE
      && decodedIRData.initialGapTicks < (RECORD_GAP_MICROS_WARNING_THRESHOLD / MICROS_PER_TICK)) {
    aSerial->println();
    aSerial->print(F("Space of "));
    aSerial->print(decodedIRData.initialGapTicks * MICROS_PER_TICK);
    aSerial->print(F(" us between two detected transmission is smaller than the minimal gap of "));
    aSerial->print(RECORD_GAP_MICROS_WARNING_THRESHOLD);
    aSerial->println(F(" us known for implemented protocols like NEC, Sony, RC5 etc.."));
    aSerial->println(F("But it can be OK for some yet unsupported protocols, and especially for repeats."));
    aSerial->println(F("If you get unexpected results, try to increase the RECORD_GAP_MICROS in IRremote.h."));
    aSerial->println();
    return true;
  }
  return false;
}
void printActiveIRProtocols(Print *aSerial) {
#if defined(DECODE_ONKYO)
    aSerial->print(F("Onkyo, "));
#elif defined(DECODE_NEC)
    aSerial->print(F("NEC/NEC2/Onkyo/Apple, "));
#endif
#if defined(DECODE_KASEIKYO)
    aSerial->print(F("Panasonic/Kaseikyo, "));
#endif
#if defined(DECODE_DENON)
    aSerial->print(F("Denon/Sharp, "));
#endif
#if defined(DECODE_SONY)
    aSerial->print(F("Sony, "));
#endif
#if defined(DECODE_RC5)
    aSerial->print(F("RC5, "));
#endif
#if defined(DECODE_RC6)
    aSerial->print(F("RC6, "));
#endif
#if defined(DECODE_LG)
    aSerial->print(F("LG, "));
#endif
#if defined(DECODE_JVC)
    aSerial->print(F("JVC, "));
#endif
#if defined(DECODE_SAMSUNG)
    aSerial->print(F("Samsung, "));
#endif
#if defined(DECODE_BEO)
    aSerial->print(F("Bang & Olufsen, "));
#endif
#if defined(DECODE_FAST)
    aSerial->print(F("FAST, "));
#endif
#if defined(DECODE_WHYNTER)
    aSerial->print(F("Whynter, "));
#endif
#if defined(DECODE_LEGO_PF)
    aSerial->print(F("Lego Power Functions, "));
#endif
#if defined(DECODE_BOSEWAVE)
    aSerial->print(F("Bosewave, "));
#endif
#if defined(DECODE_MAGIQUEST)
    aSerial->print(F("MagiQuest, "));
#endif
#if defined(DECODE_OPENLASIR)
    aSerial->print(F("OpenLASIR, "));
#endif
#if defined(DECODE_DISTANCE_WIDTH)
    aSerial->print(F("Universal Pulse Distance Width, "));
#endif
#if defined(DECODE_HASH)
    aSerial->print(F("Hash "));
#endif
}
void IRrecv::printActiveIRProtocols(Print *aSerial) { ::printActiveIRProtocols(aSerial); }
bool IRrecv::printIRResultShort(Print *aSerial, bool aCheckForRecordGapsMicros) {
  uint8_t tFlags = decodedIRData.flags;
  if (tFlags & IRDATA_FLAGS_WAS_OVERFLOW) {
    aSerial->println(F("Overflow"));
  } else {
    aSerial->print(F("Protocol="));
    aSerial->print(getProtocolString());
    if (decodedIRData.protocol == UNKNOWN) {
#if defined(DECODE_HASH)
      aSerial->print(F(" Hash=0x"));
      aSerial->print(decodedIRData.decodedRawData, HEX);
#endif
      aSerial->print(' ');
      aSerial->print((decodedIRData.rawlen + 1) / 2);
      aSerial->println(F(" bits (incl. gap and start) received"));
    } else {
      aSerial->print(F(" Address=0x"));
      aSerial->print(decodedIRData.address, HEX);
      aSerial->print(F(", Command=0x"));
      aSerial->print(decodedIRData.command, HEX);
      if (tFlags & IRDATA_FLAGS_EXTRA_INFO) {
        aSerial->print(F(", Extra=0x"));
        aSerial->print(decodedIRData.extra, HEX);
      }
      if (tFlags & IRDATA_FLAGS_PARITY_FAILED) {
        aSerial->print(F(", Parity fail"));
      }
      if (tFlags & IRDATA_FLAGS_TOGGLE_BIT) {
        aSerial->print(F(", Toggle=1"));
      }
      if (!(tFlags & IRDATA_FLAGS_IS_REPEAT) || decodedIRData.decodedRawData != 0) {
        aSerial->print(F(", Raw-Data=0x"));
        aSerial->print(decodedIRData.decodedRawData, HEX);
        aSerial->print(F(", "));
        aSerial->print(decodedIRData.numberOfBits);
        aSerial->print(F(" bits,"));
        if (tFlags & IRDATA_FLAGS_IS_MSB_FIRST) {
          aSerial->print(F(" MSB first"));
        } else {
          aSerial->print(F(" LSB first"));
        }
      }
      if (tFlags & (IRDATA_FLAGS_IS_AUTO_REPEAT | IRDATA_FLAGS_IS_REPEAT)) {
        aSerial->print(F(", "));
        if (tFlags & IRDATA_FLAGS_IS_AUTO_REPEAT) {
          aSerial->print(F("Auto-"));
        }
        aSerial->print(F("Repeat"));
      }
      aSerial->print(F(", Gap="));
      aSerial->print((uint32_t) decodedIRData.initialGapTicks * MICROS_PER_TICK);
      aSerial->print(F("us"));
      uint16_t tSumOfDurationTicks = 0;
      for (IRRawlenType i = 1; i < decodedIRData.rawlen; i++) {
        tSumOfDurationTicks += irparams.rawbuf[i];
      }
      aSerial->print(F(", Duration="));
      aSerial->print((uint32_t) tSumOfDurationTicks * MICROS_PER_TICK);
      aSerial->println(F("us"));
    }
  }
  if (aCheckForRecordGapsMicros && decodedIRData.protocol != UNKNOWN) {
    return checkForRecordGapsMicros(aSerial);
  }
  return false;
}
void printIRDataShort(Print *aSerial, IRData *aIRDataPtr) {
  aSerial->print(F("Protocol="));
  aSerial->print(getProtocolString(aIRDataPtr->protocol));
  aSerial->print(F(" Address=0x"));
  aSerial->print(aIRDataPtr->address, HEX);
  aSerial->print(F(" Command=0x"));
  aSerial->print(aIRDataPtr->command, HEX);
  aSerial->print(' ');
  aSerial->print(aIRDataPtr->numberOfBits, DEC);
  aSerial->print(F(" bits"));
  if (aIRDataPtr->flags & IRDATA_FLAGS_IS_MSB_FIRST) {
    aSerial->print(F(" MSB first"));
  } else {
    aSerial->print(F(" LSB first"));
  }
  if (aIRDataPtr->flags & (IRDATA_FLAGS_IS_AUTO_REPEAT | IRDATA_FLAGS_IS_REPEAT)) {
    aSerial->print(' ');
    if (aIRDataPtr->flags & IRDATA_FLAGS_IS_AUTO_REPEAT) {
      aSerial->print(F("Auto-"));
    }
    aSerial->print(F("Repeat"));
  }
  aSerial->println();
}
void printIRResultShort(Print *aSerial, IRData *aIRDataPtr) { printIRDataShort(aSerial, aIRDataPtr); }
void printIRResultShort(Print *aSerial, IRData *aIRDataPtr, bool aPrintRepeatGap) { printIRDataShort(aSerial, aIRDataPtr); }
uint32_t IRrecv::getTotalDurationOfRawData() {
  uint16_t tSumOfDurationTicks = 0;
  for (IRRawlenType i = 1; i < decodedIRData.rawlen; i++) {
    tSumOfDurationTicks += irparams.rawbuf[i];
  }
  return (uint32_t) tSumOfDurationTicks * MICROS_PER_TICK;
}
void printNumberOfRepeats(Print *aSerial) { aSerial->print(F(", <numberOfRepeats>")); }
void IRrecv::printIRSendUsage(Print *aSerial) {
  if (((decodedIRData.flags & (IRDATA_FLAGS_IS_AUTO_REPEAT | IRDATA_FLAGS_IS_REPEAT)) == 0x00
          || (decodedIRData.flags & IRDATA_FLAGS_IS_PROTOCOL_WITH_DIFFERENT_REPEAT))) {
#if defined(DECODE_DISTANCE_WIDTH)
    aSerial->print(F("Send with: "));
    if (decodedIRData.protocol == UNKNOWN) {
      aSerial->println();
      aSerial->print(F("  "));
      printIRResultAsCArray(aSerial);
      aSerial->print(F("  "));
    }
    aSerial->print(F("IrSender.send"));
#else
    aSerial->print(F("Send with: IrSender.send"));
#endif
    if (decodedIRData.protocol == UNKNOWN) {
      aSerial->print(F("Raw(rawIRTimings, sizeof(rawIRTimings) / sizeof(rawIRTimings[0]), 38, <RepeatPeriodMillis>"));
      printNumberOfRepeats(aSerial);
    }
    else {
      aSerial->print(getProtocolString());
      aSerial->print(F("(0x"));
      aSerial->print(decodedIRData.address, HEX);
      aSerial->print(F(", 0x"));
      aSerial->print(decodedIRData.command, HEX);
      printNumberOfRepeats(aSerial);
    }
    aSerial->print(F(");"));
    aSerial->println();
  }
}
void IRrecv::printIRResultMinimal(Print *aSerial) {
  aSerial->print(F("P="));
  aSerial->print(decodedIRData.protocol);
  if (decodedIRData.protocol == UNKNOWN) {
#if defined(DECODE_HASH)
      aSerial->print(F(" #=0x"));
      aSerial->print(decodedIRData.decodedRawData, HEX);
#endif
    aSerial->print(' ');
    aSerial->print((decodedIRData.rawlen + 1) / 2);
    aSerial->println(F(" bits received"));
  } else {
    aSerial->print(F(" A=0x"));
    aSerial->print(decodedIRData.address, HEX);
    aSerial->print(F(" C=0x"));
    aSerial->print(decodedIRData.command, HEX);
    aSerial->print(F(" Raw=0x"));
    aSerial->print(decodedIRData.decodedRawData, HEX);
    if (decodedIRData.flags & (IRDATA_FLAGS_IS_AUTO_REPEAT | IRDATA_FLAGS_IS_REPEAT)) {
      aSerial->print(F(" R"));
    }
  }
}
void IRrecv::printIRDuration(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks) {
  uint16_t tSumOfDurationTicks = 0;
  for (IRRawlenType i = 1; i < decodedIRData.rawlen; i++) {
    tSumOfDurationTicks += irparams.rawbuf[i];
  }
  aSerial->print(F("Duration="));
  if (aOutputMicrosecondsInsteadOfTicks) {
    aSerial->print((uint32_t) tSumOfDurationTicks * MICROS_PER_TICK);
    aSerial->println(F("us"));
  } else {
    aSerial->print(tSumOfDurationTicks);
    aSerial->println(F(" ticks"));
  }
}
void IRrecv::printIRResultRawFormatted(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks) {
  aSerial->print(F("rawIRTimings["));
  aSerial->print(decodedIRData.rawlen);
  aSerial->println(F("]: "));
  aSerial->print(F(" -"));
  if (aOutputMicrosecondsInsteadOfTicks) {
    aSerial->println((uint32_t) decodedIRData.initialGapTicks * MICROS_PER_TICK);
  } else {
    aSerial->println(decodedIRData.initialGapTicks);
  }
  uint_fast8_t tCounterForNewline = 6;
  uint32_t tDuration;
  uint16_t tSumOfDurationTicks = 0;
  for (IRRawlenType i = 1; i < decodedIRData.rawlen; i++) {
    auto tCurrentTicks = irparams.rawbuf[i];
    if (aOutputMicrosecondsInsteadOfTicks) {
      tDuration = tCurrentTicks * MICROS_PER_TICK;
    } else {
      tDuration = tCurrentTicks;
    }
    tSumOfDurationTicks += tCurrentTicks;
    if (!(i & 1)) {
      aSerial->print('-');
    } else {
      aSerial->print(F(" +"));
    }
    if (aOutputMicrosecondsInsteadOfTicks && tDuration < 1000) {
      aSerial->print(' ');
    }
    if (aOutputMicrosecondsInsteadOfTicks && tDuration < 100) {
      aSerial->print(' ');
    }
    if (tDuration < 10) {
      aSerial->print(' ');
    }
    aSerial->print(tDuration);
    if ((i & 1) && (i + 1) < decodedIRData.rawlen) {
      aSerial->print(',');
    }
    tCounterForNewline++;
    if ((tCounterForNewline % 8) == 0) {
      aSerial->println();
    }
  }
  aSerial->println();
  aSerial->print(F("Duration="));
  if (aOutputMicrosecondsInsteadOfTicks) {
    aSerial->print((uint32_t) tSumOfDurationTicks * MICROS_PER_TICK);
    aSerial->println(F("us"));
  } else {
    aSerial->print(tSumOfDurationTicks);
    aSerial->println(F(" ticks"));
  }
  aSerial->println();
}
void IRrecv::printIRResultAsCArray(Print *aSerial, bool aOutputMicrosecondsInsteadOfTicks, bool aDoCompensate) {
  if (aOutputMicrosecondsInsteadOfTicks) {
    aSerial->print(F("uint16_t rawIRTimings["));
  } else {
    aSerial->print(F("uint8_t rawTicks["));
  }
  aSerial->print(decodedIRData.rawlen - 1);
  aSerial->print(F("] = {"));
  for (IRRawlenType i = 1; i < decodedIRData.rawlen; i++) {
    uint32_t tDuration = irparams.rawbuf[i] * MICROS_PER_TICK;
    if (aDoCompensate) {
      if (i & 1) {
        tDuration -= MARK_EXCESS_MICROS;
      } else {
        tDuration += MARK_EXCESS_MICROS;
      }
    }
    if (aOutputMicrosecondsInsteadOfTicks) {
      aSerial->print(tDuration);
    } else {
      unsigned int tTicks = (tDuration + (MICROS_PER_TICK / 2)) / MICROS_PER_TICK;
      tTicks = (tTicks > UINT8_MAX) ? UINT8_MAX : tTicks;
      aSerial->print(tTicks);
    }
    if (i + 1 < decodedIRData.rawlen) aSerial->print(',');
    if (!(i & 1)) aSerial->print(' ');
  }
  aSerial->print(F("};"));
  aSerial->print(F("  // "));
  printIRResultShort(aSerial);
}
void IRrecv::compensateAndStoreIRResultInArray(uint8_t *aArrayPtr) {
  IRRawlenType i;
  for (i = 1; i < decodedIRData.rawlen; i++) {
    uint32_t tDuration = irparams.rawbuf[i] * MICROS_PER_TICK;
    if (i & 1) {
      tDuration -= MARK_EXCESS_MICROS;
    } else {
      tDuration += MARK_EXCESS_MICROS;
    }
    unsigned int tTicks = (tDuration + (MICROS_PER_TICK / 2)) / MICROS_PER_TICK;
    *aArrayPtr = (tTicks > UINT8_MAX) ? UINT8_MAX : tTicks;
    aArrayPtr++;
  }
}
void IRrecv::printIRResultAsCVariables(Print *aSerial) {
  if (decodedIRData.protocol != UNKNOWN) {
    aSerial->print(F("uint16_t"));
    aSerial->print(F(" address = 0x"));
    aSerial->print(decodedIRData.address, HEX);
    aSerial->println(';');
    aSerial->print(F("uint16_t"));
    aSerial->print(F(" command = 0x"));
    aSerial->print(decodedIRData.command, HEX);
    aSerial->println(';');
#if __INT_WIDTH__ < 32
    aSerial->print(F("uint32_t rawIRTimings = 0x"));
#else
    aSerial->print(F("uint64_t rawIRTimings = 0x"));
#endif
    aSerial->print(decodedIRData.decodedRawData, HEX);
    aSerial->println(';');
  }
}
static const uint16_t learnedToken = 0x0000U;
static const uint16_t learnedNonModulatedToken = 0x0100U;
static const uint16_t bitsInHexadecimal = 4U;
static const uint16_t digitsInProntoNumber = 4U;
static const uint16_t hexMask = 0xFU;
static const uint32_t referenceFrequency = 4145146UL;
static const uint16_t fallbackFrequency = 64767U;
static const uint32_t microsecondsInSeconds = 1000000UL;
static const uint16_t PRONTO_DEFAULT_GAP = 45000;
static uint16_t effectiveFrequency(uint16_t frequency) {
  return frequency > 0 ? frequency : fallbackFrequency;
}
static uint16_t toTimebase(uint16_t frequency) {
  return microsecondsInSeconds / effectiveFrequency(frequency);
}
static uint16_t toFrequencyCode(uint16_t frequency) {
  return referenceFrequency / effectiveFrequency(frequency);
}
static char DigitToHex(uint8_t x) {
  return (char) (x <= 9 ? ('0' + x) : ('A' + (x - 10)));
}
static void dumpDigitHex(Print *aSerial, uint8_t number) {
  aSerial->print(DigitToHex(number));
}
static void dumpNumberHex(Print *aSerial, uint16_t number) {
  for (uint16_t i = 0; i < digitsInProntoNumber; i++) {
    uint16_t shifts = bitsInHexadecimal * (digitsInProntoNumber - 1 - i);
    dumpDigitHex(aSerial, (number >> shifts) & hexMask);
  }
  aSerial->print(' ');
}
static void dumpDurationHex(Print *aSerial, uint32_t duration, uint16_t timebase) {
  dumpNumberHex(aSerial, (duration + timebase / 2) / timebase);
}
static void compensateAndDumpSequence(Print *aSerial, const volatile IRRawbufType *data, size_t length, uint16_t timebase) {
  for (size_t i = 0; i < length; i++) {
    uint32_t tDuration = data[i] * MICROS_PER_TICK;
    if (i & 1) {
      tDuration -= getMarkExcessMicros();
    } else {
      tDuration += getMarkExcessMicros();
    }
    dumpDurationHex(aSerial, tDuration, timebase);
  }
  dumpDurationHex(aSerial, PRONTO_DEFAULT_GAP, timebase);
}
void IRrecv::compensateAndPrintIRResultAsPronto(Print *aSerial, uint16_t aFrequencyHertz) {
  aSerial->println(F("Pronto Hex as string without repeat sequence"));
  aSerial->print(F("char prontoData[] = \""));
  dumpNumberHex(aSerial, aFrequencyHertz > 0 ? learnedToken : learnedNonModulatedToken);
  dumpNumberHex(aSerial, toFrequencyCode(aFrequencyHertz));
  dumpNumberHex(aSerial, (decodedIRData.rawlen + 1) / 2);
  dumpNumberHex(aSerial, 0);
  uint16_t timebase = toTimebase(aFrequencyHertz);
  compensateAndDumpSequence(aSerial, &irparams.rawbuf[1], decodedIRData.rawlen - 1, timebase);
  aSerial->println(F("\";"));
}
class PrintULL {
public:
  static size_t print(Print *aSerial, unsigned long long n, int base) { return aSerial->print((IRDecodedRawDataType)n, base); }
  static size_t println(Print *aSerial, unsigned long long n, int base) { return aSerial->println((IRDecodedRawDataType)n, base); }
};
`;

// What a sketch in the style of version 2 needs besides. It gives the numbers that version 2 gave.
export const IRREMOTE_OLD = String.raw`bool IRrecv::decode(decode_results *aResults) {
  static bool sMessageWasSent = false;
  sMessageWasSent = true;
  if (!decode()) return false;
  bool _simShort = decodedIRData.rawlen == 4 && (decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT);
  aResults->decode_type = decodedIRData.protocol == UNKNOWN && !_simShort ? UNKNOWN : NEC;
  aResults->value = _simShort ? REPEAT : aResults->decode_type == NEC ? bitreverse32Bit(decodedIRData.decodedRawData) : (uint32_t)decodedIRData.decodedRawData;
  aResults->bits = _simShort ? 0 : 32;
  aResults->address = decodedIRData.address;
  aResults->isRepeat = _simShort;
  aResults->rawbuf = (uint16_t *)_simIrRaw(&irparams);
  aResults->rawlen = decodedIRData.rawlen;
  aResults->overflow = decodedIRData.flags & IRDATA_FLAGS_WAS_OVERFLOW;
  return true;
}
`;
