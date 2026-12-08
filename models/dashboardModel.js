const { pool, queryDatabase, queryDatabasePromise } = require('../config/database');
const { notOverdueSql, checkInBlockedBy, listOverdue, listMissed, notifiesProperty, listPastCheckoutTime } = require('../helpers/overdueRooms');
const { syncPerNightServices } = require('../utils/perNightServices');
const { followGuest } = require('../helpers/roomOccupancy');
const { quoteRoomTransfer, addRoomTransferLine } = require('../helpers/roomTransferCharge');
const axios = require('axios');

class DashboardModel {
  // Home Assistant integration - TEMPORARILY COMMENTED OUT DUE TO CONNECTION ISSUES
  // static HOME_ASSISTANT_URL = 'http://124.105.224.223:8010';
  // static HA_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiIwNmM5ZTE0NWM4YTk0OGMzOWMwMzczOTQ1YWQ3ZmU5YyIsImlhdCI6MTc0Mjg2Mzk5NiwiZXhwIjoyMDU4MjIzOTk2fQ.-lpBSu2I-jtbaS81_1oUrCDNb-A_pBiO6Fv3cGGq370';

  // Fetch Home Assistant state - TEMPORARILY COMMENTED OUT DUE TO CONNECTION ISSUES
  /*
  static async fetchHAState(deviceId) {
    try {
      const response = await axios.get(`${DashboardModel.HOME_ASSISTANT_URL}/api/states/${deviceId}`, {
        headers: {
          'Authorization': `Bearer ${DashboardModel.HA_TOKEN}`,
          'Content-Type': 'application/json'
        }
      });
      return response.data.state;
    } catch (error) {
      console.error(`Error fetching HA state for device ${deviceId}:`, error.message);
      return 'off';
    }
  }
  */

  // Time utility functions
  static isCurrentTimeWithinSchedule(timeSchedule) {
    if (!timeSchedule) return false;
    
    const now = new Date();
    const currentTime = now.getHours() * 60 + now.getMinutes();
    
    const [start, end] = timeSchedule.split('-').map(time => {
      const [hours, minutes] = time.trim().split(':').map(Number);
      return hours * 60 + minutes;
    });
    
    return currentTime >= start && currentTime <= end;
  }

  static timeAgo(date) {
    const now = new Date();
    const past = new Date(date);
    const diffInSeconds = Math.floor((now - past) / 1000);
    
    if (diffInSeconds < 60) return `${diffInSeconds} seconds ago`;
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)} minutes ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)} hours ago`;
    return `${Math.floor(diffInSeconds / 86400)} days ago`;
  }

  // Get user info
  static async getUserInfo(userId) {
    try {
      const users = await queryDatabasePromise('SELECT FULLNAME, PERMISSIONS, TAB_ORDER FROM user_info WHERE IDno = ?', [userId]);
      return users[0] || null;
    } catch (error) {
      throw error;
    }
  }

  // Get employees
  static async getEmployees() {
    try {
      const employees = await queryDatabasePromise(`
        SELECT e.FULLNAME, e.DEPARTMENT, e.PHOTO, IFNULL(s.status, 'Off Duty') AS status, s.timeSchedule, s.start, s.end 
        FROM schedules s 
        LEFT JOIN employee e 
        ON e.FULLNAME = s.title 
        WHERE e.ACTIVE = 1 AND e.DEPARTMENT IN ('Front Desk', 'Housekeeping', 'Maintenance')
      `);
      return employees;
    } catch (error) {
      throw error;
    }
  }

  // Get today check-in details
  static async getTodayCheckInDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CustomerName,
          c.IS_GROUP,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          NULL AS RoomRate,
          rt.NAME AS RoomType,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
          b.BOOKING_STATUS AS BookingStatus,
          b.GUESTS_COUNT AS GuestCount,
          b.REMARKS AS BookingRemarks,
          b.CONFIRMATION_NUMBER,
          b.BOOKING_CHANNEL,
          b.AGENCY_PAYER,
          b.IS_DIRECT_RESERVATION,
          b.BED_COUNT,
          b.REMARKS,
          b.CHECK_IN_STATUS,
          b.LATE_CHECKOUT,
          COALESCE(b.IS_CONTRACTED_RATE, 0) AS IS_CONTRACTED_RATE,
          bill.QTY,
          (
            COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
            + COALESCE(bill.AMENITIES_CHARGE, 0)
            + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
            + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
            - COALESCE(bill.RESERVATION_FEE, 0)
            - COALESCE(bill.DISCOUNT_AMOUNT, 0)
          ) AS TotalCost,
          COALESCE((
            SELECT SUM(p.AMOUNT_PAID)
            FROM payments p
            WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
              AND (
                p.BOOKING_ID = b.IDNo
                OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
              )
          ), 0) AS TotalPaid,
          GREATEST(0, 
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            )
            - COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0)
          ) AS Balance,
          COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
          gt.TYPE AS CUSTOMER_TYPE,
          gl.TYPE AS CUSTOMER_LEVEL,
          COALESCE(rm.remarks_count, 0) AS RemarksCount
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN (
          SELECT BOOKING_ID, COUNT(*) as remarks_count 
          FROM remarks 
          WHERE ACTIVE = 1 
          GROUP BY BOOKING_ID
        ) rm ON b.IDNo = rm.BOOKING_ID
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND DATE(b.CHECK_IN_DATE) <= CURDATE()
          AND b.IS_OCCUPIED = 0
          AND b.BOOKING_STATUS IN ('pending', 'check-In')
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get group booking details
  static async getGroupBookingDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.IS_GROUP,
          c.NAME AS CustomerName,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          NULL AS RoomRate,
          rt.NAME AS RoomType,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
          b.BOOKING_STATUS AS BookingStatus,
          b.GUESTS_COUNT AS GuestCount,
          b.REMARKS AS BookingRemarks,
          b.CONFIRMATION_NUMBER,
          b.BOOKING_CHANNEL,
          b.AGENCY_PAYER,
          b.GROUP_BOOKING_ID,
          b.REMARKS,
          bill.QTY,
          (
            COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
            + COALESCE(bill.AMENITIES_CHARGE, 0)
            + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
            + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
            - COALESCE(bill.RESERVATION_FEE, 0)
            - COALESCE(bill.DISCOUNT_AMOUNT, 0)
          ) AS TotalCost,
          COALESCE((
            SELECT SUM(p.AMOUNT_PAID)
            FROM payments p
            WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
              AND (
                p.BOOKING_ID = b.IDNo
                OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
              )
          ), 0) AS TotalPaid,
          GREATEST(0, 
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            )
            - COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0)
          ) AS Balance,
          COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
          gt.TYPE AS CUSTOMER_TYPE,
          gl.TYPE AS CUSTOMER_LEVEL,
          COALESCE(rm.remarks_count, 0) AS RemarksCount
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN (
          SELECT BOOKING_ID, COUNT(*) as remarks_count 
          FROM remarks 
          WHERE ACTIVE = 1 
          GROUP BY BOOKING_ID
        ) rm ON b.IDNo = rm.BOOKING_ID
       WHERE b.ACTIVE = 1
         AND b.PROPERTY_ID = ?
         AND r.ROOM_STATUS IN (2, 4)  -- Include Occupied (2) and Cleaning (4) rooms
         AND (
           -- Show all bookings that are still checked in (haven't checked out yet)
           b.BOOKING_STATUS = 'check-In'
           OR
           -- OR show only check-out bookings from TODAY
           (b.BOOKING_STATUS = 'check-Out' AND DATE(b.CHECK_OUT_DATE) = CURRENT_DATE())
         )
         AND b.IS_OCCUPIED = 1
         AND c.IS_GROUP = 1
         AND r.ROOM_STATUS != 1  -- Exclude rooms that are already cleaned (Available = 1)
        ORDER BY b.GROUP_BOOKING_ID ASC, r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get late in/out details
  static async getLateInOutDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b1.ROOM_ID, 
          r.ROOM_NUMBER, 
          r.ROOM_FLOOR,
          c1.NAME AS CurrentGuest,
          c2.NAME AS NextGuest,
          b1.IDNo AS CurrentBookingID, 
          b1.CHECK_OUT_DATE AS CurrentCheckoutDate, 
          b1.BOOKING_STATUS AS CurrentBookingStatus,
          b1.TRANSFER AS CurrentTransferStatus,
          b1.LATE_CHECKOUT AS CurrentLateCheckout,
          b1.CHECK_IN_STATUS AS CurrentCheckInStatus,
          b2.IDNo AS NextBookingID, 
          b2.CHECK_IN_DATE AS NextCheckInDate, 
          b2.BOOKING_STATUS AS NextBookingStatus,
          b2.TRANSFER AS NextTransferStatus,
          b2.LATE_CHECKOUT AS NextLateCheckout,
          b2.CHECK_IN_STATUS AS NextCheckInStatus
        FROM booking b1
        JOIN room r ON b1.ROOM_ID = r.IDNo
        LEFT JOIN customer c1 ON b1.CUSTOMER_ID = c1.IDNo
        LEFT JOIN booking b2 ON b1.ROOM_ID = b2.ROOM_ID 
          AND DATE(b2.CHECK_IN_DATE) = DATE(b1.CHECK_OUT_DATE)
          AND b2.ACTIVE = 1
        LEFT JOIN customer c2 ON b2.CUSTOMER_ID = c2.IDNo
        WHERE
          b1.LATE_CHECKOUT = 1
          AND b2.CHECK_IN_STATUS = 0
          AND b1.ACTIVE = 1 AND b1.PROPERTY_ID = ? AND (DATE(b2.CHECK_IN_STATUS) = CURDATE() OR DATE(b1.CHECK_OUT_DATE) = CURDATE())
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get today checked out details
  static async getTodayCheckedOutDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CustomerName,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          NULL AS RoomRate,
          rt.NAME AS RoomType,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
          b.BOOKING_STATUS AS BookingStatus,
          b.GUESTS_COUNT AS GuestCount,
          b.REMARKS AS BookingRemarks,
          b.CONFIRMATION_NUMBER,
          b.BOOKING_CHANNEL,
          b.AGENCY_PAYER,
          b.LATE_CHECKOUT,
          COALESCE(b.IS_CONTRACTED_RATE, 0) AS IS_CONTRACTED_RATE,
          b.REMARKS,
          bill.QTY,
          (
            COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
            + COALESCE(bill.AMENITIES_CHARGE, 0)
            + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
            + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
            - COALESCE(bill.RESERVATION_FEE, 0)
            - COALESCE(bill.DISCOUNT_AMOUNT, 0)
          ) AS TotalCost,
          COALESCE((
            SELECT SUM(p.AMOUNT_PAID)
            FROM payments p
            WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
              AND (
                p.BOOKING_ID = b.IDNo
                OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
              )
          ), 0) AS TotalPaid,
          GREATEST(0, 
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            )
            - COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0)
          ) AS Balance,
          COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
          gt.TYPE AS CUSTOMER_TYPE,
          gl.TYPE AS CUSTOMER_LEVEL,
          COALESCE(rm.remarks_count, 0) AS RemarksCount
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN (
          SELECT BOOKING_ID, COUNT(*) as remarks_count 
          FROM remarks 
          WHERE ACTIVE = 1 
          GROUP BY BOOKING_ID
        ) rm ON b.IDNo = rm.BOOKING_ID
        WHERE b.ACTIVE = 1
          AND b.PROPERTY_ID = ?
          AND (
            (b.BOOKING_STATUS = 'check-In' AND DATE(b.CHECK_OUT_DATE) <= CURDATE())
            OR
            (b.BOOKING_STATUS = 'check-Out' AND DATE(b.CHECK_OUT_DATE) = CURDATE())
          )
            AND r.ROOM_STATUS != 1
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get extended details
  static async getExtendedDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CustomerName,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          NULL AS RoomRate,
          rt.NAME AS RoomType,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
          b.BOOKING_STATUS AS BookingStatus,
          b.GUESTS_COUNT AS GuestCount,
          b.CONFIRMATION_NUMBER,
          b.BOOKING_CHANNEL,
          b.AGENCY_PAYER,
          b.TRANSFER,
          b.LATE_CHECKOUT,
          COALESCE(b.IS_CONTRACTED_RATE, 0) AS IS_CONTRACTED_RATE,
          b.EXTENDED,
          bill.QTY,
          bill.PAYMENT_STATUS,
          (
            COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
            + COALESCE(bill.AMENITIES_CHARGE, 0)
            + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
            + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
            - COALESCE(bill.RESERVATION_FEE, 0)
            - COALESCE(bill.DISCOUNT_AMOUNT, 0)
          ) AS TotalCost,
          COALESCE((
            SELECT SUM(p.AMOUNT_PAID)
            FROM payments p
            WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
              AND (
                p.BOOKING_ID = b.IDNo
                OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
              )
          ), 0) AS TotalPaid,
          GREATEST(0, 
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            )
            - COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0)
          ) AS Balance,
          COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
          gt.TYPE AS CUSTOMER_TYPE,
          gl.TYPE AS CUSTOMER_LEVEL,
          COALESCE(rm.remarks_count, 0) AS RemarksCount
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        LEFT JOIN (
          SELECT BOOKING_ID, COUNT(*) as remarks_count 
          FROM remarks 
          WHERE ACTIVE = 1 
          GROUP BY BOOKING_ID
        ) rm ON b.IDNo = rm.BOOKING_ID
        WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ? AND r.ROOM_STATUS = 2 AND b.BOOKING_STATUS = 'check-In' AND b.EXTENDED = 1
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get late checkout details
  static async getLateCheckOutDetails(propertyId) {
    try {
      const details = await queryDatabasePromise(`
        SELECT 
          b.IDNo AS BookingID,
          b.CUSTOMER_ID,
          c.NAME AS CustomerName,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          NULL AS RoomRate,
          rt.NAME AS RoomType,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE,
          DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
          b.BOOKING_STATUS AS BookingStatus,
          b.GUESTS_COUNT AS GuestCount,
          b.REMARKS,
          b.CONFIRMATION_NUMBER,
          b.BOOKING_CHANNEL,
          b.AGENCY_PAYER,
          b.TRANSFER,
          b.TRANSFER_FROM,
          b.LATE_CHECKOUT,
          COALESCE(b.IS_CONTRACTED_RATE, 0) AS IS_CONTRACTED_RATE,
          bill.QTY,
          (
            COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
            + COALESCE(bill.AMENITIES_CHARGE, 0)
            + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
            + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
            - COALESCE(bill.RESERVATION_FEE, 0)
            - COALESCE(bill.DISCOUNT_AMOUNT, 0)
          ) AS TotalCost,
          COALESCE((
            SELECT SUM(p.AMOUNT_PAID)
            FROM payments p
            WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
              AND (
                p.BOOKING_ID = b.IDNo
                OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
              )
          ), 0) AS TotalPaid,
          GREATEST(0, 
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            )
            - COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0)
          ) AS Balance,
          COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
          gt.TYPE AS CUSTOMER_TYPE,
          gl.TYPE AS CUSTOMER_LEVEL,
          COALESCE(rm.remarks_count, 0) AS RemarksCount
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
        LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
        LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN (
          SELECT BOOKING_ID, COUNT(*) as remarks_count 
          FROM remarks 
          WHERE ACTIVE = 1 
          GROUP BY BOOKING_ID
        ) rm ON b.IDNo = rm.BOOKING_ID
        WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ? AND (DATE(b.CHECK_OUT_DATE) = CURDATE()) AND b.BOOKING_STATUS = 'check-In' AND b.LATE_CHECKOUT = 1
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return details;
    } catch (error) {
      throw error;
    }
  }

  // Get dashboard counts
  static async getDashboardCounts(propertyId) {
    try {
      const queries = {
        bookingToday: {
          sql: `
          SELECT COUNT(*) AS totalBookingsToday
          FROM booking
          WHERE DATE(CHECK_IN_DATE) <= CURDATE()
            AND BOOKING_STATUS IN ('pending', 'check-In')
            AND IS_OCCUPIED = 0
            AND ACTIVE = 1
            AND PROPERTY_ID = ?
        `, params: [propertyId] },
        todayCheckedIn: {
          sql: `
          SELECT COUNT(*) AS TODAY_CHECKEDIN
          FROM booking
          WHERE ACTIVE = 1 AND BOOKING_STATUS = 'check-In' AND IS_OCCUPIED = 1 AND PROPERTY_ID = ?
        `, params: [propertyId] },
        todayCheckedOut: {
          sql: `
          SELECT COUNT(*) AS TODAY_CHECKEDOUT
          FROM booking
          WHERE DATE(CHECK_OUT_DATE) = CURDATE()
            AND ACTIVE = 1
            AND PROPERTY_ID = ?
        `, params: [propertyId] },
        extended: {
          sql: `
          SELECT COUNT(*) AS EXTENDED
          FROM booking
          WHERE ACTIVE = 1 AND BOOKING_STATUS = 'check-In' AND EXTENDED = 1 AND PROPERTY_ID = ?
        `, params: [propertyId] },
        lateInOut: {
          sql: `
          SELECT COUNT(*) AS TotalLateInOut
          FROM booking b1
          JOIN room r ON b1.ROOM_ID = r.IDNo
          LEFT JOIN customer c1 ON b1.CUSTOMER_ID = c1.IDNo
          LEFT JOIN booking b2 ON b1.ROOM_ID = b2.ROOM_ID
            AND DATE(b2.CHECK_IN_DATE) = DATE(b1.CHECK_OUT_DATE)
            AND b2.ACTIVE = 1
          LEFT JOIN customer c2 ON b2.CUSTOMER_ID = c2.IDNo
          WHERE
            b1.LATE_CHECKOUT = 1
            AND b2.CHECK_IN_STATUS = 0
            AND (DATE(b2.CHECK_IN_STATUS) = CURDATE() OR DATE(b1.CHECK_OUT_DATE) = CURDATE())
            AND b1.ACTIVE = 1
            AND b1.PROPERTY_ID = ?
        `, params: [propertyId] },
        bookingMonthly: {
          sql: `
          SELECT
            COUNT(*) AS totalBookingsMonthly,
            SUM(CASE
              WHEN DATE(CHECK_IN_DATE) < CURDATE()
              THEN 1
              ELSE 0
            END) AS completedBookingsMonthly,
            SUM(CASE
              WHEN DATE(CHECK_IN_DATE) >= CURDATE()
              THEN 1
              ELSE 0
            END) AS pendingBookingsMonthly
          FROM booking
          WHERE MONTH(CHECK_IN_DATE) = MONTH(CURDATE())
            AND YEAR(CHECK_IN_DATE) = YEAR(CURDATE())
            AND ACTIVE = 1
            AND PROPERTY_ID = ?
        `, params: [propertyId] },
        totalSales: {
          sql: `
          SELECT SUM((bl.ROOM_CHARGE * bl.QTY) + bl.AMENITIES_CHARGE) AS totalSales
          FROM billing bl
          JOIN booking b ON b.IDNo = bl.BOOKING_ID
          WHERE bl.PAYMENT_STATUS = 'paid' AND b.PROPERTY_ID = ?
        `, params: [propertyId] },
        lateCheckOut: {
          sql: `
          SELECT COUNT(*) AS LATE_CHECKOUT
          FROM booking
          WHERE LATE_CHECKOUT = 1
          AND ACTIVE = 1 AND BOOKING_STATUS = 'check-In' AND DATE(CHECK_OUT_DATE) = CURDATE() AND PROPERTY_ID = ?
        `, params: [propertyId] },
        occupiedNotMove: {
          sql: `
          SELECT COUNT(*) AS OccupiedNotMove
          FROM booking
          WHERE BOOKING_STATUS = 'check-In' AND IS_OCCUPIED = 0 AND PROPERTY_ID = ?
        `, params: [propertyId] }
      };

      const results = {};
      for (const [key, { sql, params }] of Object.entries(queries)) {
        results[key] = await queryDatabasePromise(sql, params);
      }

      return results;
    } catch (error) {
      throw error;
    }
  }

  // Get room statuses
  static async getRoomStatuses(propertyId) {
    try {
      const statuses = await queryDatabasePromise(`
        SELECT
          COUNT(*) AS totalRooms,
          SUM(CASE WHEN ROOM_STATUS = 1 THEN 1 ELSE 0 END) AS availableRooms,
          SUM(CASE WHEN ROOM_STATUS = 2 THEN 1 ELSE 0 END) AS occupiedRooms,
          SUM(CASE WHEN ROOM_STATUS = 3 THEN 1 ELSE 0 END) AS underMaintenanceRooms,
          SUM(CASE WHEN ROOM_STATUS = 4 THEN 1 ELSE 0 END) AS cleaningRooms
        FROM room
        WHERE ACTIVE = 1 AND PROPERTY_ID = ?
      `, [propertyId]);
      return statuses;
    } catch (error) {
      throw error;
    }
  }

  // Get room details
  static async getRoomDetails(propertyId) {
    try {
      const queries = {
        available: { sql: `
          SELECT
            R.ROOM_NUMBER,
            RT.NAME AS ROOM_TYPE,
            R.ROOM_MAX,
            R.ROOM_BED,
            R.ROOM_SIZE,
            R.ROOM_FLOOR,
            NULL AS FINAL_PRICE,
            GROUP_CONCAT(A.NAME SEPARATOR ', ') AS AMENITIES
          FROM
            room R
          JOIN
            room_type RT ON R.ROOM_TYPE_ID = RT.IDNo
          LEFT JOIN
            room_amenities RA ON R.IDNo = RA.ROOM_ID AND RA.ACTIVE = 1
          LEFT JOIN
            amenity A ON RA.AMENITY_ID = A.IDNo
          WHERE
            R.ACTIVE = 1 AND R.ROOM_STATUS = 1 AND R.PROPERTY_ID = ?
          GROUP BY
            R.IDNo
            ORDER BY R.ROOM_NUMBER ASC
        `, params: [propertyId] },
        underMaintenance: { sql: `
          SELECT
            R.ROOM_NUMBER,
            RT.NAME AS ROOM_TYPE,
            R.ROOM_MAX,
            R.ROOM_BED,
            R.ROOM_SIZE,
            R.ROOM_FLOOR,
            NULL AS FINAL_PRICE,
            GROUP_CONCAT(A.NAME SEPARATOR ', ') AS AMENITIES
          FROM
            room R
          JOIN
            room_type RT ON R.ROOM_TYPE_ID = RT.IDNo
          LEFT JOIN
            room_amenities RA ON R.IDNo = RA.ROOM_ID AND RA.ACTIVE = 1
          LEFT JOIN
            amenity A ON RA.AMENITY_ID = A.IDNo
          WHERE
            R.ACTIVE = 1 AND R.ROOM_STATUS = 3 AND R.PROPERTY_ID = ?
          GROUP BY
            R.IDNo
            ORDER BY R.ROOM_NUMBER ASC
        `, params: [propertyId] },
        cleaning: { sql: `
          SELECT
            R.IDNo AS ROOM_ID,
            R.ROOM_NUMBER,
            RT.NAME AS ROOM_TYPE,
            R.ROOM_MAX,
            R.ROOM_BED,
            R.ROOM_SIZE,
            R.ROOM_FLOOR,
            NULL AS FINAL_PRICE,
            GROUP_CONCAT(A.NAME SEPARATOR ', ') AS AMENITIES
          FROM
            room R
          JOIN
            room_type RT ON R.ROOM_TYPE_ID = RT.IDNo
          LEFT JOIN
            room_amenities RA ON R.IDNo = RA.ROOM_ID AND RA.ACTIVE = 1
          LEFT JOIN
            amenity A ON RA.AMENITY_ID = A.IDNo
          WHERE
            R.ACTIVE = 1 AND R.ROOM_STATUS = 4 AND R.PROPERTY_ID = ?
          GROUP BY
            R.IDNo
            ORDER BY R.ROOM_NUMBER ASC
        `, params: [propertyId] },
        occupied: { sql: `
          SELECT 
            b.IDNo AS BookingID,
            b.CUSTOMER_ID,
            c.NAME AS CustomerName,
            c.IS_GROUP,
            c.CONTACTNo,
            gt.TYPE AS GuestType,
            gl.TYPE AS GuestLevel,
            b.ROOM_ID,
            r.ROOM_NUMBER,
            r.ROOM_FLOOR,
            r.CLEAN_UP_DEVICE_ID AS DeviceID, 
            r.DND_DEVICE_ID AS DndID,
            r.HSENSOR_DEVICE_ID AS SensorID,
            r.CHOLDER_DEVICE_ID AS CholderID,
            NULL AS RoomRate,
            rt.NAME AS RoomType,
            b.CHECK_IN_DATE,
            b.CHECK_OUT_DATE,
            DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
            b.BOOKING_STATUS AS BookingStatus,
            b.GUESTS_COUNT AS GuestCount,
            b.REMARKS,
            b.CONFIRMATION_NUMBER,
            b.BOOKING_CHANNEL,
            b.AGENCY_PAYER,
            b.TRANSFER,
            b.TRANSFER_FROM,
            b.LATE_CHECKOUT,
            COALESCE(b.IS_CONTRACTED_RATE, 0) AS IS_CONTRACTED_RATE,
            bill.QTY,
            b.IS_OCCUPIED,
            bill.PAYMENT_STATUS,
            b.EXTENDED_DAYS,
            b.EXTENDED,
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            ) AS TotalCost,
            COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0) AS TotalPaid,
            GREATEST(0, 
              (
                COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
                + COALESCE(bill.AMENITIES_CHARGE, 0)
                + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
                + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
                - COALESCE(bill.RESERVATION_FEE, 0)
                - COALESCE(bill.DISCOUNT_AMOUNT, 0)
              )
              - COALESCE((
                SELECT SUM(p.AMOUNT_PAID)
                FROM payments p
                WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                  AND (
                    p.BOOKING_ID = b.IDNo
                    OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                    OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                  )
              ), 0)
            ) AS Balance,
            COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
            COALESCE(rm.remarks_count, 0) AS RemarksCount
          FROM booking b
          LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
          LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
          LEFT JOIN room r ON b.ROOM_ID = r.IDNo
          LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
          LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
          LEFT JOIN (
            SELECT BOOKING_ID, COUNT(*) as remarks_count 
            FROM remarks 
            WHERE ACTIVE = 1 
            GROUP BY BOOKING_ID
          ) rm ON b.IDNo = rm.BOOKING_ID
          WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ? AND r.ROOM_STATUS = 2 AND b.BOOKING_STATUS = 'check-In' AND b.IS_OCCUPIED = 1
          ORDER BY r.ROOM_NUMBER ASC
        `, params: [propertyId] },
        transferred: { sql: `
          SELECT 
            b.IDNo AS BookingID,
            b.CUSTOMER_ID,
            c.NAME AS CustomerName,
            b.ROOM_ID,
            r.ROOM_NUMBER,
            r.ROOM_FLOOR,
            r.CLEAN_UP_DEVICE_ID AS DeviceID, 
            r.HSENSOR_DEVICE_ID AS SensorID,
            r.CHOLDER_DEVICE_ID AS CholderID,
            NULL AS RoomRate,
            rt.NAME AS RoomType,
            b.CHECK_IN_DATE,
            b.CHECK_OUT_DATE,
            DATEDIFF(b.CHECK_OUT_DATE, b.CHECK_IN_DATE) AS TotalDays,
            b.BOOKING_STATUS AS BookingStatus,
            b.GUESTS_COUNT AS GuestCount,
            b.REMARKS,
            b.CONFIRMATION_NUMBER,
            b.BOOKING_CHANNEL,
            b.AGENCY_PAYER,
            b.TRANSFER,
            b.TRANSFER_FROM,
            bill.QTY,
            (
              COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
              + COALESCE(bill.AMENITIES_CHARGE, 0)
              + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
              + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
              - COALESCE(bill.RESERVATION_FEE, 0)
              - COALESCE(bill.DISCOUNT_AMOUNT, 0)
            ) AS TotalCost,
            COALESCE((
              SELECT SUM(p.AMOUNT_PAID)
              FROM payments p
              WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                AND (
                  p.BOOKING_ID = b.IDNo
                  OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                  OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                )
            ), 0) AS TotalPaid,
            GREATEST(0, 
              (
                COALESCE(bill.ROOM_CHARGE * bill.QTY, 0)
                + COALESCE(bill.AMENITIES_CHARGE, 0)
                + COALESCE((SELECT SUM(be.COST * be.QTY) FROM booking_extension be WHERE be.BOOKING_ID = b.IDNo AND be.ACTIVE = 1), 0)
                + COALESCE((SELECT SUM(bs.TOTAL_COST) FROM booking_service bs WHERE bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1), 0)
                - COALESCE(bill.RESERVATION_FEE, 0)
                - COALESCE(bill.DISCOUNT_AMOUNT, 0)
              )
              - COALESCE((
                SELECT SUM(p.AMOUNT_PAID)
                FROM payments p
                WHERE p.PAYMENT_TYPE NOT IN ('reservation_fee', 'discount', 'security_deposit', 'refund') AND NOT (p.PAYMENT_METHOD IN ('credit', 'marker') AND p.SETTLED_DATE IS NULL)
                  AND (
                    p.BOOKING_ID = b.IDNo
                    OR p.BOOKING_EXTENSION_ID IN (SELECT IDNo FROM booking_extension be2 WHERE be2.BOOKING_ID = b.IDNo AND be2.ACTIVE = 1)
                    OR p.BOOKING_SERVICE_ID IN (SELECT IDNo FROM booking_service bs2 WHERE bs2.BOOKING_ID = b.IDNo AND bs2.ACTIVE = 1)
                  )
              ), 0)
            ) AS Balance,
            COALESCE(bill.PAYMENT_STATUS, 'Not Paid') AS PaymentStatus,
            gt.TYPE AS CUSTOMER_TYPE,
            gl.TYPE AS CUSTOMER_LEVEL,
            COALESCE(rm.remarks_count, 0) AS RemarksCount
          FROM booking b
          LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
          LEFT JOIN guest_type gt ON c.TYPE = gt.IDNo
          LEFT JOIN guest_level gl ON c.LEVEL = gl.IDNo
          LEFT JOIN billing bill ON b.IDNo = bill.BOOKING_ID
          LEFT JOIN room r ON b.ROOM_ID = r.IDNo
          LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          LEFT JOIN (
            SELECT BOOKING_ID, COUNT(*) as remarks_count 
            FROM remarks 
            WHERE ACTIVE = 1 
            GROUP BY BOOKING_ID
          ) rm ON b.IDNo = rm.BOOKING_ID
          WHERE b.ACTIVE = 1 AND b.PROPERTY_ID = ? AND r.ROOM_STATUS = 2 AND b.BOOKING_STATUS = 'check-In' AND b.TRANSFER != 0
          ORDER BY r.ROOM_NUMBER ASC
        `, params: [propertyId] }
      };

      const results = {};
      for (const [key, { sql, params }] of Object.entries(queries)) {
        results[key] = await queryDatabasePromise(sql, params);
      }

      return results;
    } catch (error) {
      throw error;
    }
  }

  // Get room data
  static async getRoomData(propertyId) {
    try {
      const rooms = await queryDatabasePromise(`
        SELECT
          r.ROOM_NUMBER,
          r.ROOM_TYPE_ID,
          rt.NAME AS ROOM_TYPE_NAME,
          r.ROOM_STATUS,
          r.ROOM_MAINTENANCE_STATUS
        FROM room r
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_NUMBER ASC
      `, [propertyId]);
      return rooms;
    } catch (error) {
      throw error;
    }
  }

  // Get floors
  static async getFloors(propertyId) {
    try {
      const floors = await queryDatabasePromise(`
        SELECT DISTINCT ROOM_FLOOR AS floor FROM room WHERE ACTIVE = 1 AND PROPERTY_ID = ?
      `, [propertyId]);
      return floors;
    } catch (error) {
      throw error;
    }
  }

  // Real data for the navbar's Notifications (bell) and Cleaning Notifications
  // (broom) dropdowns - today's check-ins/pickups/check-outs still pending,
  // and rooms currently in the cleaning ROOM_STATUS (4). Deliberately lean
  // queries (not the full booking-detail ones the dashboard tabs use) since
  // this powers a shared navbar polled from every page.
  // "Pending": the guest is not checked out and nobody knows yet (he is outside, waiting). The BOOKING gets the status 'out-pending' (it is no longer
  // checked in: not Occupied, not counted, no block, no more reminders; its bar shows a PENDING tag), and the room is dirty first, then available
  // again. Only a guest who is checked in. Returns { success, message, roomNumber, guest }.
  static async markOutPending(bookingId, userId = null, propertyId = null) {
    const { bookingInfo, otherGuestsIn, setRoomStatus } = require('../helpers/roomOccupancy');
    const info = await bookingInfo(bookingId);
    if (!info || (propertyId && Number(info.propertyId) !== Number(propertyId))) return { success: false, message: 'Booking not found.' };
    if (info.status !== 'check-In') return { success: false, message: 'Only a guest who is checked in can be marked Pending.' };
    const rows = await queryDatabasePromise('SELECT b.ROOM_ID, r.ROOM_NUMBER, r.ROOM_STATUS FROM booking b JOIN room r ON r.IDNo = b.ROOM_ID WHERE b.IDNo = ? LIMIT 1', [bookingId]);
    const room = rows[0];
    const done = await queryDatabasePromise(
      "UPDATE booking SET BOOKING_STATUS = 'out-pending', IS_OCCUPIED = 0, EDITED_DT = NOW() WHERE IDNo = ? AND ACTIVE = 1 AND BOOKING_STATUS = 'check-In'", [bookingId]);
    if (!done.affectedRows) return { success: false, message: 'Booking not found.' };
    // the room: dirty (Cleaning) unless somebody else is checked in to it, or it is Out of order / Tenant
    if (room && !(await otherGuestsIn(room.ROOM_ID, bookingId)) && ![3, 5].includes(Number(room.ROOM_STATUS))) {
      await setRoomStatus(room.ROOM_ID, 4, { bookingId, info, userId, via: 'Pending' });
    }
    return { success: true, roomNumber: room ? room.ROOM_NUMBER : null, guest: info.guest };
  }

  static async getNavbarNotifications(propertyId) {
    try {
      const [checkIns, checkOuts, pickups, cleaningRooms, overdueCheckouts, missedArrivals, pendingDecisions] = await Promise.all([
        queryDatabasePromise(`
          SELECT b.IDNo AS BookingID, c.NAME AS GuestName, r.ROOM_NUMBER AS RoomNumber,
                 b.CHECK_IN_DATE AS ScheduleTime
          FROM booking b
          LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
          LEFT JOIN room r ON r.IDNo = b.ROOM_ID
          WHERE b.ACTIVE = 1 AND b.BOOKING_STATUS = 'pending'
            AND b.PROPERTY_ID = ?
            AND DATE(b.CHECK_IN_DATE) = CURDATE()
          ORDER BY b.CHECK_IN_DATE ASC
        `, [propertyId]),
        queryDatabasePromise(`
          SELECT b.IDNo AS BookingID, c.NAME AS GuestName, r.ROOM_NUMBER AS RoomNumber,
                 b.CHECK_OUT_DATE AS ScheduleTime
          FROM booking b
          LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
          LEFT JOIN room r ON r.IDNo = b.ROOM_ID
          WHERE b.ACTIVE = 1 AND b.BOOKING_STATUS = 'check-In'
            AND b.PROPERTY_ID = ?
            AND DATE(b.CHECK_OUT_DATE) = CURDATE()
          ORDER BY b.CHECK_OUT_DATE ASC
        `, [propertyId]),
        queryDatabasePromise(`
          SELECT b.IDNo AS BookingID, c.NAME AS GuestName, r.ROOM_NUMBER AS RoomNumber,
                 b.PICKUP_DATE AS ScheduleTime, b.FLIGHT_NUMBER AS FlightNumber
          FROM booking b
          LEFT JOIN customer c ON c.IDNo = b.CUSTOMER_ID
          LEFT JOIN room r ON r.IDNo = b.ROOM_ID
          INNER JOIN booking_service bs ON bs.BOOKING_ID = b.IDNo AND bs.ACTIVE = 1
          INNER JOIN services s ON s.IDNo = bs.SERVICE_ID AND s.SERVICE_CATEGORY = 'Pick & Drop'
              AND LOWER(s.SERVICE_NAME) LIKE '%pick%'
          WHERE b.ACTIVE = 1
            AND b.PROPERTY_ID = ?
            AND b.BOOKING_STATUS NOT IN ('cancelled', 'void', 'no-show')
            AND b.PICKUP_DATE IS NOT NULL
            AND DATE(b.PICKUP_DATE) = CURDATE()
          GROUP BY b.IDNo, c.NAME, r.ROOM_NUMBER, b.PICKUP_DATE, b.FLIGHT_NUMBER
          ORDER BY b.PICKUP_DATE ASC
        `, [propertyId]),
        queryDatabasePromise(`
          SELECT IDNo AS RoomID, ROOM_NUMBER AS RoomNumber, ROOM_FLOOR AS RoomFloor, EDITED_DT AS SinceDT
          FROM room
          WHERE ACTIVE = 1 AND ROOM_STATUS = 4 AND PROPERTY_ID = ?
          ORDER BY ROOM_NUMBER ASC
        `, [propertyId]),
        // guests still checked in after their check-out day: the front desk has to check them out (their rooms are blocked meanwhile).
        // The notification is for every property (the missed-arrival one below is still Clark Central only).
        listOverdue(propertyId),
        // reservations whose arrival day has passed without a check-in (Clark Central only; listMissed checks the property itself)
        listMissed(propertyId),
        // guests 12 hours past their check-out time: Check out / Extend / Pending (every property)
        listPastCheckoutTime(propertyId)
      ]);

      return { checkIns, checkOuts, pickups, cleaningRooms, overdueCheckouts, missedArrivals, pendingDecisions };
    } catch (error) {
      throw error;
    }
  }

  // Get cleanup notifications
  static async getCleanupNotifications() {
    try {
      const notifications = await queryDatabasePromise('SELECT * FROM cleanup_notifications ORDER BY created_at DESC');
      return notifications;
    } catch (error) {
      throw error;
    }
  }

  // Get complaints/requests/remarks summary counts
  static async getComplaintRequestSummary() {
    try {
      const complaintsCompleted = await queryDatabasePromise(
        `SELECT COUNT(*) AS cnt FROM complaint_request WHERE TYPE='complaint' AND STATUS = 1 AND ACTIVE = 1`
      );
      const complaintsPending = await queryDatabasePromise(
        `SELECT COUNT(*) AS cnt FROM complaint_request WHERE TYPE='complaint' AND STATUS = 0 AND ACTIVE = 1`
      );
      const requestsCompleted = await queryDatabasePromise(
        `SELECT COUNT(*) AS cnt FROM complaint_request WHERE TYPE='request' AND STATUS = 1 AND ACTIVE = 1`
      );
      const requestsPending = await queryDatabasePromise(
        `SELECT COUNT(*) AS cnt FROM complaint_request WHERE TYPE='request' AND STATUS = 0 AND ACTIVE = 1`
      );
      const remarksTotal = await queryDatabasePromise(
        `SELECT COUNT(*) AS cnt FROM remarks WHERE ACTIVE = 1`
      );

      return {
        complaintsCompleted: complaintsCompleted[0]?.cnt || 0,
        complaintsPending: complaintsPending[0]?.cnt || 0,
        requestsCompleted: requestsCompleted[0]?.cnt || 0,
        requestsPending: requestsPending[0]?.cnt || 0,
        remarksTotal: remarksTotal[0]?.cnt || 0
      };
    } catch (error) {
      throw error;
    }
  }

  // Get all complaints with booking details
  // NOTE: not property-scoped - complaint_request has no PROPERTY_ID column
  // (it's outside the Phase 1 schema change) and cr.BOOKING_ID can be NULL
  // (a general complaint not tied to any booking), so filtering via the
  // booking join would wrongly hide those. Left as-is per the "ambiguous ->
  // don't guess" rule; revisit if Complaints/Requests/Remarks get their own
  // PROPERTY_ID in a later phase.
  static async getAllComplaints() {
    try {
      const complaints = await queryDatabasePromise(`
        SELECT 
          cr.IDNo,
          cr.BOOKING_ID,
          cr.TYPE,
          cr.DETAILS,
          cr.STATUS,
          cr.ENCODED_DT,
          cr.COMPLETED_DT,
          cr.ENCODED_BY,
          cr.COMPLETED_BY,
          u1.FULLNAME AS ENCODED_BY_NAME,
          u3.FULLNAME AS COMPLETED_BY_NAME,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          c.NAME AS CUSTOMER_NAME,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE
        FROM complaint_request cr
        LEFT JOIN booking b ON cr.BOOKING_ID = b.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN user_info u1 ON cr.ENCODED_BY = u1.IDno
        LEFT JOIN user_info u3 ON cr.COMPLETED_BY = u3.IDno
        WHERE cr.TYPE = 'complaint' AND cr.ACTIVE = 1
        ORDER BY cr.ENCODED_DT DESC, cr.IDNo DESC
      `);
      return complaints;
    } catch (error) {
      throw error;
    }
  }

  // Get all requests with booking details
  // NOTE: not property-scoped - same reasoning as getAllComplaints above.
  static async getAllRequests() {
    try {
      const requests = await queryDatabasePromise(`
        SELECT 
          cr.IDNo,
          cr.BOOKING_ID,
          cr.TYPE,
          cr.DETAILS,
          cr.STATUS,
          cr.ENCODED_DT,
          cr.COMPLETED_DT,
          cr.ENCODED_BY,
          cr.COMPLETED_BY,
          u1.FULLNAME AS ENCODED_BY_NAME,
          u3.FULLNAME AS COMPLETED_BY_NAME,
          b.ROOM_ID,
          r.ROOM_NUMBER,
          c.NAME AS CUSTOMER_NAME,
          b.CHECK_IN_DATE,
          b.CHECK_OUT_DATE
        FROM complaint_request cr
        LEFT JOIN booking b ON cr.BOOKING_ID = b.IDNo
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN user_info u1 ON cr.ENCODED_BY = u1.IDno
        LEFT JOIN user_info u3 ON cr.COMPLETED_BY = u3.IDno
        WHERE cr.TYPE = 'request' AND cr.ACTIVE = 1
        ORDER BY cr.ENCODED_DT DESC, cr.IDNo DESC
      `);
      return requests;
    } catch (error) {
      throw error;
    }
  }

  // Get all remarks with booking details
  // NOTE: not property-scoped - same reasoning as getAllComplaints above
  // (remarks has no PROPERTY_ID either, and r.BOOKING_ID can be NULL).
  static async getAllRemarks() {
    try {
      const remarks = await queryDatabasePromise(`
        SELECT 
          r.IDNo,
          r.BOOKING_ID,
          r.CATEGORY,
          r.REMARK_TEXT,
          r.ENCODED_DT,
          r.EDITDED_DT,
          r.ENCODED_BY,
          r.EDITDED_BY,
          u1.FULLNAME AS ENCODED_BY_NAME,
          u2.FULLNAME AS EDITDED_BY_NAME,
          b.ROOM_ID,
          rm.ROOM_NUMBER,
          c.NAME AS CUSTOMER_NAME
        FROM remarks r
        LEFT JOIN booking b ON r.BOOKING_ID = b.IDNo
        LEFT JOIN room rm ON b.ROOM_ID = rm.IDNo
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        LEFT JOIN user_info u1 ON r.ENCODED_BY = u1.IDno
        LEFT JOIN user_info u2 ON r.EDITDED_BY = u2.IDno
        WHERE r.ACTIVE = 1
        ORDER BY r.ENCODED_DT DESC, r.IDNo DESC
      `);
      return remarks;
    } catch (error) {
      throw error;
    }
  }

  // Get transfer logs
   // Get transfer logs
  static async getTransferLogs(occupiedRoomDetails) {
    try {
      const transferLogs = {};
      
      for (const room of occupiedRoomDetails) {
        const logs = await queryDatabasePromise(`
          SELECT 
            rtl.IDNo AS LogID,
            rtl.BOOKING_ID AS BookingID,
            rtl.OLD_ROOM_ID,
            oldRoom.ROOM_NUMBER AS OldRoomNumber,
            rtl.NEW_ROOM_ID,
            newRoom.ROOM_NUMBER AS NewRoomNumber,
            rtl.TRANSFER_DATE
          FROM room_transfer_logs rtl
          LEFT JOIN room oldRoom ON oldRoom.IDNo = rtl.OLD_ROOM_ID
          LEFT JOIN room newRoom ON newRoom.IDNo = rtl.NEW_ROOM_ID
          WHERE rtl.BOOKING_ID = ?
          ORDER BY rtl.TRANSFER_DATE ASC
        `, [room.BookingID]);

        transferLogs[room.BookingID] = logs.map(log => ({
          ...log,
          FORMATTED_DATE: new Date(log.TRANSFER_DATE).toLocaleString('en-US', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true
          })
        }));
      }
      
      return transferLogs;
    } catch (error) {
      throw error;
    }
  }

  // Update cleanup notification
  static async updateCleanupNotification(room) {
    // Implementation for cleanup notification update
    // This would typically update the cleanup_notifications table
    // For now, we'll just return the room as is
    return room;
  }

  // Process room data
  static processRoomData(roomDataResults) {
    return roomDataResults.map(room => {
      let status = 'Unknown';
      const roomStatus = Number(room.ROOM_STATUS);
      
      switch(roomStatus) {
        case 1:
          status = 'Available';
          break;
        case 2:
          status = 'Occupied';
          break;
        case 3:
          status = 'Under Maintenance';
          break;
        case 4:
          status = 'Cleaning';
          break;
        case 5:
          status = 'Tenant';
          break;
        default:
          status = 'Unknown';
      }

      let badgeClass = 'label-default';
      switch(status) {
        case 'Available':
          badgeClass = 'label-success';
          break;
        case 'Cleaning':
          badgeClass = 'label-warning';
          break;
        case 'Occupied':
          badgeClass = 'label-danger';
          break;
        case 'Under Maintenance':
          badgeClass = 'label-default';
          break;
        default:
          badgeClass = 'label-default';
      }

      return {
        ROOM_NUMBER: room.ROOM_NUMBER,
        ROOM_TYPE_NAME: room.ROOM_TYPE_NAME || 'N/A',
        ROOM_DESCRIPTION: room.ROOM_DESCRIPTION,
        status,
        badgeClass
      };
    });
  }

  // Categorize employees
  static categorizeEmployees(employeesResults) {
    return employeesResults.map(employee => {
      if (employee.status.toLowerCase() === 'on duty' && employee.timeSchedule) {
        if (DashboardModel.isCurrentTimeWithinSchedule(employee.timeSchedule)) {
          return { ...employee, status: 'On Duty' };
        }
      } else if (employee.status.toLowerCase() === 'on leave') {
        return { ...employee, status: 'On Leave' };
      } else if (employee.status.toLowerCase() === 'absent') {
        return { ...employee, status: 'Absent' };
      }
      return { ...employee, status: 'Off Duty' };
    });
  }

  // Update device statuses
  // TEMPORARILY COMMENTED OUT DUE TO CONNECTION ISSUES
  /*
  static async updateDeviceStatuses(occupiedRoomDetails) {
    try {
      const deviceStatusPromises = occupiedRoomDetails.map(async (room) => {
        room.makeUpStatus = room.DeviceID
          ? await DashboardModel.fetchHAState(room.DeviceID)
          : 'off';

        room.dndStatus = room.DndID
          ? await DashboardModel.fetchHAState(room.DndID)
          : 'off';

        room.cholderStatus = room.CholderID
          ? await DashboardModel.fetchHAState(room.CholderID)
          : 'off';

        await DashboardModel.updateCleanupNotification(room);
        return room;
      });

      return await Promise.all(deviceStatusPromises);
    } catch (error) {
      throw error;
    }
  }
  */

  // Update booking status
  static async updateBookingStatus(bookingId, status, lateCheckOut = null, encodedBy = null) {
    try {
      const prevRows = await queryDatabasePromise(
        `SELECT BOOKING_STATUS FROM booking WHERE IDNo = ? AND ACTIVE = 1 LIMIT 1`,
        [bookingId]
      );
      const previousStatus = prevRows[0]?.BOOKING_STATUS;
      if (status === 'check-In' && previousStatus !== 'check-In') {
        const blockedBy = await checkInBlockedBy(bookingId);
        if (blockedBy) throw new Error(blockedBy);
      }

      // Stamp the actual check-in / check-out time when the status moves there.
      // Hotel day rolls over at 6 AM: a Late Check-In (CHECK_IN_STATUS = 0)
      // actually arriving 12:00 AM-5:59 AM is still arriving for the
      // PREVIOUS hotel-day, so the recorded date rolls back one day (same
      // time-of-day kept) via DATE_SUB(NOW(), INTERVAL 1 DAY). NOW() and
      // all DATETIME columns are plain naive local wall-clock values
      // (confirmed: session/global time_zone = SYSTEM, no UTC conversion
      // at the DB layer), so HOUR(NOW()) already reads the local hour
      // directly - no timezone offset needed here.
      // See the identical logic in bookingModel.js/updateBookingStatus.
      let tsSet = '';
      if (status === 'check-In') tsSet = `, ACTUAL_CHECK_IN_DT = COALESCE(
        ACTUAL_CHECK_IN_DT,
        CASE
          WHEN CHECK_IN_STATUS = 0 AND HOUR(NOW()) BETWEEN 0 AND 5
            THEN DATE_SUB(NOW(), INTERVAL 1 DAY)
          ELSE NOW()
        END
      )`;
      else if (status === 'check-Out') tsSet = ', ACTUAL_CHECK_OUT_DT = NOW()';

      // Checked in = occupied; undoing a check-in (back to pending) = not occupied again.
      // check-Out leaves IS_OCCUPIED alone (the checkout flow handles the room).
      const occSet = status === 'check-In' ? ', IS_OCCUPIED = 1' : status === 'pending' ? ', IS_OCCUPIED = 0' : '';
      let query = `UPDATE booking SET BOOKING_STATUS = ?${occSet}${tsSet} WHERE IDNo = ? AND ACTIVE = 1`;
      let params = [status, bookingId];

      if (lateCheckOut !== null && lateCheckOut !== '') {
        query = `UPDATE booking SET BOOKING_STATUS = ?, LATE_CHECKOUT = ?${occSet}${tsSet} WHERE IDNo = ? AND ACTIVE = 1`;
        params = [status, lateCheckOut, bookingId];
      }

      const result = await queryDatabasePromise(query, params);

      if (result.affectedRows > 0 && (status === 'check-In' || (status === 'pending' && previousStatus === 'check-In'))) {
        const roomRows = await queryDatabasePromise(`SELECT ROOM_ID FROM booking WHERE IDNo = ? LIMIT 1`, [bookingId]);
        const roomId = roomRows[0] && roomRows[0].ROOM_ID;
        if (roomId) {
          if (status === 'check-In') {
            await queryDatabasePromise(`UPDATE room SET ROOM_STATUS = 2 WHERE IDNo = ? AND ACTIVE = 1`, [roomId]);
          } else {
            // Undo: free the room only when no other checked-in guest is still in it.
            await queryDatabasePromise(
              `UPDATE room SET ROOM_STATUS = 1 WHERE IDNo = ? AND ACTIVE = 1 AND ROOM_STATUS = 2
               AND NOT EXISTS (SELECT 1 FROM booking WHERE ROOM_ID = ? AND ACTIVE = 1 AND BOOKING_STATUS = 'check-In')`,
              [roomId, roomId]
            );
          }
        }
      }

      if (result.affectedRows > 0 && previousStatus === 'check-Out' && status === 'check-In') {
        await DashboardModel.revertSecurityDepositRefund(bookingId, encodedBy);
      }

      return result.affectedRows > 0;
    } catch (error) {
      throw error;
    }
  }

  // Get security deposit records for a booking (held + refunded history)
  static async getSecurityDeposit(bookingId) {
    try {
      const rows = await queryDatabasePromise(
        `SELECT sd.IDNo, sd.AMOUNT, sd.PAYMENT_METHOD, sd.STATUS, sd.REMARKS,
                sd.DEDUCTION_AMOUNT, sd.CASH_REFUND_AMOUNT, sd.APPLIED_TO_BALANCE,
                sd.COLLECTED_AT, sd.REFUNDED_AT,
                u.FULLNAME AS COLLECTED_BY, ru.FULLNAME AS REFUNDED_BY_NAME
         FROM security_deposits sd
         LEFT JOIN user_info u ON u.IDNo = sd.ENCODED_BY
         LEFT JOIN user_info ru ON ru.IDNo = sd.REFUNDED_BY
         WHERE sd.BOOKING_ID = ? AND sd.ACTIVE = 1
         ORDER BY sd.COLLECTED_AT DESC`,
        [bookingId]
      );

      const heldRows = rows.filter(row => row.STATUS === 'held');
      const heldAmount = heldRows.reduce((sum, row) => sum + (parseFloat(row.AMOUNT) || 0), 0);
      const refundedAmount = rows
        .filter(row => row.STATUS === 'refunded')
        .reduce((sum, row) => sum + (parseFloat(row.AMOUNT) || 0), 0);

      const mapRecord = (row) => ({
        id: row.IDNo,
        amount: parseFloat(row.AMOUNT) || 0,
        paymentMethod: row.PAYMENT_METHOD,
        status: row.STATUS,
        remarks: row.REMARKS,
        deductionAmount: parseFloat(row.DEDUCTION_AMOUNT) || 0,
        cashRefundAmount: parseFloat(row.CASH_REFUND_AMOUNT) || 0,
        appliedToBalance: parseFloat(row.APPLIED_TO_BALANCE) || 0,
        collectedAt: row.COLLECTED_AT,
        collectedBy: row.COLLECTED_BY,
        refundedAt: row.REFUNDED_AT,
        refundedBy: row.REFUNDED_BY_NAME
      });

      return {
        exists: heldAmount > 0,
        amount: heldAmount,
        heldAmount,
        refundedAmount,
        hasHistory: rows.length > 0,
        records: rows.map(mapRecord),
        heldRecords: heldRows.map(mapRecord)
      };
    } catch (error) {
      throw error;
    }
  }

  // Revert a processed security deposit refund (undo mistaken refund)
  static async revertSecurityDepositRefund(bookingId) {
    try {
      const refundedRows = await queryDatabasePromise(
        `SELECT IDNo FROM security_deposits
         WHERE BOOKING_ID = ? AND ACTIVE = 1 AND STATUS = 'refunded'`,
        [bookingId]
      );

      if (!refundedRows.length) {
        return { reverted: false };
      }

      await queryDatabasePromise('START TRANSACTION');

      for (const row of refundedRows) {
        const depositTag = `security deposit #${row.IDNo}`;

        await queryDatabasePromise(
          `DELETE FROM payments
           WHERE BOOKING_ID = ?
             AND PAYMENT_TYPE = 'room'
             AND REMARKS LIKE ?`,
          [bookingId, `%${depositTag}%`]
        );

        // Legacy: remove old cash-refund rows if any were recorded before separation
        await queryDatabasePromise(
          `DELETE FROM payments
           WHERE BOOKING_ID = ?
             AND PAYMENT_TYPE = 'security_deposit_refund'
             AND REMARKS LIKE ?`,
          [bookingId, `%${depositTag}%`]
        );

        await queryDatabasePromise(
          `UPDATE security_deposits
           SET STATUS = 'held',
               REFUNDED_AT = NULL,
               REFUNDED_BY = NULL,
               DEDUCTION_AMOUNT = NULL,
               CASH_REFUND_AMOUNT = NULL,
               APPLIED_TO_BALANCE = NULL
           WHERE IDNo = ? AND ACTIVE = 1`,
          [row.IDNo]
        );
      }

      await queryDatabasePromise('COMMIT');
      return { reverted: true, count: refundedRows.length };
    } catch (error) {
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Record security deposit and check in guest (atomic)
  static async checkInWithSecurityDeposit(bookingId, { depositAmount, paymentMethod, remarks, earlyCheckInFee, earlyFeePayLater = false, encodedBy }) {
    try {
      await queryDatabasePromise('START TRANSACTION');

      const bookingRows = await queryDatabasePromise(
        `SELECT IDNo, BOOKING_STATUS, CHECK_IN_STATUS, ROOM_ID FROM booking WHERE IDNo = ? AND ACTIVE = 1 LIMIT 1`,
        [bookingId]
      );

      if (bookingRows.length === 0) {
        await queryDatabasePromise('ROLLBACK');
        return { success: false, message: 'Booking not found.' };
      }

      if (bookingRows[0].BOOKING_STATUS !== 'pending') {
        await queryDatabasePromise('ROLLBACK');
        return { success: false, message: 'Only pending bookings can be checked in.' };
      }

      // another guest of this room is overdue (checked in past the check-out day): this booking cannot be checked in until they are out
      const blockedBy = await checkInBlockedBy(bookingId);
      if (blockedBy) {
        await queryDatabasePromise('ROLLBACK');
        return { success: false, message: blockedBy };
      }

      const depositInfo = await DashboardModel.getSecurityDeposit(bookingId);
      let recordedDeposit = depositInfo.amount;

      if (!depositInfo.exists) {
        const amount = parseFloat(depositAmount);

        if (amount > 0) {
          if (!paymentMethod) {
            await queryDatabasePromise('ROLLBACK');
            return { success: false, message: 'Payment method is required.' };
          }

          const depositRemarks = remarks?.trim() || 'Security deposit collected at check-in';

          await queryDatabasePromise(
            `INSERT INTO security_deposits (BOOKING_ID, AMOUNT, PAYMENT_METHOD, STATUS, REMARKS, ENCODED_BY, COLLECTED_AT, ACTIVE)
             VALUES (?, ?, ?, 'held', ?, ?, NOW(), 1)`,
            [bookingId, amount, paymentMethod, depositRemarks, encodedBy]
          );
          recordedDeposit = amount;
        } else {
          recordedDeposit = 0;
        }
      }

      // Late check-in (hotel rule, like KGrand): arriving from 12:00 AM to 5:59 AM is declared Late automatically
      // (CHECK_IN_STATUS = 0 - the calendar bar gets its Late marker) and belongs to the previous hotel day.
      const updateResult = await queryDatabasePromise(
        `UPDATE booking SET BOOKING_STATUS = 'check-In', IS_OCCUPIED = 1,
          CHECK_IN_STATUS = CASE WHEN HOUR(NOW()) BETWEEN 0 AND 5 THEN 0 ELSE CHECK_IN_STATUS END,
          ACTUAL_CHECK_IN_DT = COALESCE(
          ACTUAL_CHECK_IN_DT,
          CASE
            WHEN HOUR(NOW()) BETWEEN 0 AND 5
              THEN DATE_SUB(NOW(), INTERVAL 1 DAY)
            ELSE NOW()
          END
        ), EDITED_DT = NOW() WHERE IDNo = ? AND ACTIVE = 1`,
        [bookingId]
      );

      if (updateResult.affectedRows === 0) {
        await queryDatabasePromise('ROLLBACK');
        return { success: false, message: 'Failed to update booking status.' };
      }

      // Checked in = occupied: the room goes Occupied (2) together with the booking.
      // (There is no separate "Move to Occupied" step any more.)
      if (bookingRows[0].ROOM_ID) {
        await queryDatabasePromise(`UPDATE room SET ROOM_STATUS = 2 WHERE IDNo = ? AND ACTIVE = 1`, [bookingRows[0].ROOM_ID]);
      }

      // Early check-in fee: paid on the spot at check-in (unlike adding "Early
      // Check In" as a service afterward via Edit Details, which stays unpaid
      // until checkout - that path is untouched). Still tracked as a
      // booking_service row (SERVICE_ID 70) so it correctly rolls into the
      // booking's Total Amount, but inserted/updated as 'paid' immediately
      // with a matching payments row - same pattern Add Booking already uses
      // for a pre-paid Late Checkout fee - so it shows on the Payments page
      // right away and the guest's balance doesn't move because of it.
      // Not gated to CHECK_IN_STATUS = 2 - the fee section itself is shown by
      // real clock time regardless of the booking's Regular/Late/Early flag,
      // so saving it needs to match that.
      const earlyFeeNum = Math.max(0, parseFloat(earlyCheckInFee) || 0);
      if (earlyFeeNum > 0) {
        const existing = await queryDatabasePromise(
          `SELECT IDNo FROM booking_service WHERE BOOKING_ID = ? AND SERVICE_ID = 70 AND ACTIVE = 1 LIMIT 1`,
          [bookingId]
        );

        let bookingServiceId;
        if (existing.length) {
          bookingServiceId = existing[0].IDNo;
          await queryDatabasePromise(
            `UPDATE booking_service SET TOTAL_COST = ?, STATUS = ?, ENCODED_DT = NOW() WHERE IDNo = ?`,
            [earlyFeeNum, earlyFeePayLater ? 'unpaid' : 'paid', bookingServiceId]
          );
        } else {
          const insertResult = await queryDatabasePromise(
            `INSERT INTO booking_service (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, ENCODED_BY, ENCODED_DT, ACTIVE)
             VALUES (?, 70, 1, ?, ?, ?, NOW(), 1)`,
            [bookingId, earlyFeeNum, earlyFeePayLater ? 'unpaid' : 'paid', encodedBy]
          );
          bookingServiceId = insertResult.insertId;
        }

        // Pay at check-out: the fee only goes on the bill (Unpaid) - no payment is recorded now.
        if (!earlyFeePayLater) {
          await queryDatabasePromise(
            `INSERT INTO payments (BOOKING_ID, BOOKING_SERVICE_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, REMARKS, ENCODED_BY)
             VALUES (?, ?, ?, 'cash', 'service', NOW(), 'Early check-in fee', ?)`,
            [bookingId, bookingServiceId, earlyFeeNum, encodedBy]
          );
        }
      }

      await queryDatabasePromise('COMMIT');
      return {
        success: true,
        message: depositInfo.exists
          ? 'Guest checked in successfully.'
          : recordedDeposit > 0
            ? `Security deposit of ₱${recordedDeposit.toLocaleString('en-US', { minimumFractionDigits: 2 })} recorded. Guest checked in successfully.`
            : 'Guest checked in successfully.',
        data: { bookingId, status: 'check-In', securityDeposit: recordedDeposit }
      };
    } catch (error) {
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Process security deposit at checkout (refund, deduct, or apply to balance)
  static async processSecurityDepositAtCheckout(bookingId, { action, deductAmount = 0, applyRemainderToBalance = false, remarks, encodedBy }) {
    const BookingModel = require('./bookingModel');

    try {
      const depositInfo = await DashboardModel.getSecurityDeposit(bookingId);
      const balanceData = await BookingModel.getUnpaidBalance(bookingId);
      const unpaidBalance = parseFloat(balanceData.total_unpaid_balance) || 0;

      if (!depositInfo.exists) {
        return {
          success: true,
          noDeposit: true,
          remainingBalance: unpaidBalance
        };
      }

      const totalHeld = depositInfo.amount;
      const depositRecords = depositInfo.heldRecords || [];

      const validActions = ['full_refund', 'partial_deduct', 'apply_to_balance'];
      if (!validActions.includes(action)) {
        return { success: false, message: 'Invalid refund action.' };
      }

      let deduction = 0;
      let cashRefund = 0;
      let appliedToBalance = 0;

      if (action === 'full_refund') {
        cashRefund = totalHeld;
      } else if (action === 'partial_deduct') {
        deduction = parseFloat(deductAmount);
        if (isNaN(deduction) || deduction < 0) {
          return { success: false, message: 'Please enter a valid deduction amount.' };
        }
        if (deduction > totalHeld) {
          return { success: false, message: 'Deduction cannot exceed the security deposit amount.' };
        }
        const remainder = totalHeld - deduction;
        if (applyRemainderToBalance) {
          if (unpaidBalance <= 0) {
            return { success: false, message: 'No outstanding balance to apply the remainder to.' };
          }
          appliedToBalance = Math.min(remainder, unpaidBalance);
          cashRefund = Math.max(0, remainder - appliedToBalance);
        } else {
          cashRefund = remainder;
        }
      } else if (action === 'apply_to_balance') {
        if (unpaidBalance <= 0) {
          return { success: false, message: 'No outstanding balance to apply the deposit to.' };
        }
        deduction = Math.min(Math.max(0, parseFloat(deductAmount) || 0), totalHeld);
        const afterDeduction = totalHeld - deduction;
        appliedToBalance = Math.min(afterDeduction, unpaidBalance);
        cashRefund = Math.max(0, afterDeduction - appliedToBalance);
      }

      const actionLabels = {
        full_refund: 'Full refund at checkout',
        partial_deduct: applyRemainderToBalance
          ? `Partial deduct at checkout (deducted ₱${deduction.toFixed(2)}, ₱${appliedToBalance.toFixed(2)} to balance, ₱${cashRefund.toFixed(2)} cash refund)`
          : `Partial refund at checkout (deducted ₱${deduction.toFixed(2)})`,
        apply_to_balance: `Applied to balance at checkout (₱${appliedToBalance.toFixed(2)} to balance, ₱${cashRefund.toFixed(2)} cash refund)`
      };

      await queryDatabasePromise('START TRANSACTION');

      for (const record of depositRecords) {
        const share = totalHeld > 0 ? record.amount / totalHeld : 0;
        const recordDeduction = deduction * share;
        const recordApplied = appliedToBalance * share;
        const recordCashRefund = cashRefund * share;
        const depositTag = `security deposit #${record.id}`;

        if (recordApplied > 0) {
          const paymentRemarks = remarks?.trim()
            || `Applied from ${depositTag} at checkout (₱${recordApplied.toFixed(2)})`;
          await queryDatabasePromise(
            `INSERT INTO payments (BOOKING_ID, AMOUNT_PAID, PAYMENT_METHOD, PAYMENT_TYPE, PAYMENT_DATE, ENCODED_BY, REMARKS)
             VALUES (?, ?, 'cash', 'room', NOW(), ?, ?)`,
            [bookingId, recordApplied, encodedBy, paymentRemarks]
          );
        }

        const recordNote = [
          actionLabels[action],
          recordApplied > 0 ? `Applied to balance: ₱${recordApplied.toFixed(2)}` : null,
          recordCashRefund > 0 ? `Cash refund: ₱${recordCashRefund.toFixed(2)}` : null,
          recordDeduction > 0 ? `Deducted: ₱${recordDeduction.toFixed(2)}` : null,
          remarks?.trim() || null
        ].filter(Boolean).join(' | ');

        await queryDatabasePromise(
          `UPDATE security_deposits
           SET STATUS = 'refunded',
               REFUNDED_AT = NOW(),
               REFUNDED_BY = ?,
               DEDUCTION_AMOUNT = ?,
               CASH_REFUND_AMOUNT = ?,
               APPLIED_TO_BALANCE = ?,
               REMARKS = ?
           WHERE IDNo = ? AND ACTIVE = 1 AND STATUS = 'held'`,
          [
            encodedBy,
            recordDeduction > 0 ? recordDeduction : null,
            recordCashRefund > 0 ? recordCashRefund : null,
            recordApplied > 0 ? recordApplied : null,
            recordNote,
            record.id
          ]
        );
      }

      await queryDatabasePromise('COMMIT');

      const updatedBalance = await BookingModel.getUnpaidBalance(bookingId);

      return {
        success: true,
        action,
        depositAmount: totalHeld,
        deduction,
        cashRefund,
        appliedToBalance,
        remainingBalance: parseFloat(updatedBalance.total_unpaid_balance) || 0,
        message: appliedToBalance > 0 && cashRefund > 0
          ? `₱${appliedToBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} applied to balance, ₱${cashRefund.toLocaleString('en-US', { minimumFractionDigits: 2 })} cash refund.`
          : appliedToBalance > 0
            ? `₱${appliedToBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} applied to balance.`
            : cashRefund > 0
              ? `₱${cashRefund.toLocaleString('en-US', { minimumFractionDigits: 2 })} security deposit refunded.`
              : deduction > 0
                ? `₱${deduction.toLocaleString('en-US', { minimumFractionDigits: 2 })} deducted from security deposit.`
                : 'Security deposit processed.'
      };
    } catch (error) {
      await queryDatabasePromise('ROLLBACK');
      throw error;
    }
  }

  // Update room status
  static async updateRoomStatus(roomId, status) {
    try {
      const query = 'UPDATE room SET ROOM_STATUS = ? WHERE IDNo = ? AND ACTIVE = 1';
      const result = await queryDatabasePromise(query, [status, roomId]);
      return result.affectedRows > 0;
    } catch (error) {
      throw error;
    }
  }

  // Bulk room status update (e.g. "Clean All Rooms" - move every room in the
  // Cleaning Room tab to Available in one call instead of one at a time).
  static async updateRoomStatusBulk(roomIds, status) {
    try {
      const query = 'UPDATE room SET ROOM_STATUS = ? WHERE IDNo IN (?) AND ACTIVE = 1';
      const result = await queryDatabasePromise(query, [status, roomIds]);
      return result.affectedRows;
    } catch (error) {
      throw error;
    }
  }

  // Get room monitoring data
  // singlePanel (Pool Villa): its rooms have no floor, so instead of the 3rd-6th
  // floor grouping every active room of the property comes back under one
  // 'villa' key.
  static async getRoomMonitoringData(propertyId, singlePanel = false) {
    try {
      if (singlePanel) {
        const all = await queryDatabasePromise(`
          SELECT r.ROOM_NUMBER, r.ROOM_STATUS, r.ROOM_BED, r.ROOM_TYPE_ID
          FROM room r
          WHERE r.ACTIVE = 1 AND r.PROPERTY_ID = ?
          ORDER BY r.ROOM_NUMBER ASC
        `, [propertyId]);
        return {
          villa: all.map(room => ({
            ROOM_NUMBER: room.ROOM_NUMBER,
            ROOM_STATUS: room.ROOM_STATUS,
            ROOM_BED: room.ROOM_BED || 1,
            ROOM_TYPE_ID: room.ROOM_TYPE_ID
          }))
        };
      }

      const rooms = await queryDatabasePromise(`
        SELECT r.IDNo, r.ROOM_NUMBER, r.ROOM_FLOOR, r.ROOM_STATUS, r.ROOM_BED, r.ROOM_MAX, r.ROOM_TYPE_ID, r.ACTIVE
        FROM room r
        WHERE r.ROOM_FLOOR IN (3, 4, 5, 6) AND r.ACTIVE = 1 AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
      `, [propertyId]);

      const floors = { 3: [], 4: [], 5: [], 6: [] };

      rooms.forEach(room => {
        // parseInt kung sakaling string
        const floorNum = parseInt(room.ROOM_FLOOR, 10);
        if (!isNaN(floorNum) && floors[floorNum]) {
          floors[floorNum].push({
            ROOM_NUMBER: room.ROOM_NUMBER,
            ROOM_STATUS: room.ROOM_STATUS,
            ROOM_BED: room.ROOM_BED || 1,
            ROOM_TYPE_ID: room.ROOM_TYPE_ID
          });
        }
      });

      return floors;
    } catch (error) {
      throw error;
    }
  }

  // Get available rooms for transfer
  static async getAvailableRoomsForTransfer(currentRoom, checkOutDate, bookingId = null, propertyId) {
    try {
      // Look up the transferred booking's own stay so we can exclude any room that
      // already has an overlapping reservation (a room can be physically vacant now
      // -- ROOM_STATUS = 1 -- yet still be booked for a future/overlapping range).
      let stayStart = null;
      let stayEnd = null;
      if (bookingId) {
        const bkRows = await queryDatabasePromise(
          `SELECT CHECK_IN_DATE, CHECK_OUT_DATE FROM booking WHERE IDNo = ? AND ACTIVE = 1 LIMIT 1`,
          [bookingId]
        );
        if (bkRows.length) {
          stayStart = bkRows[0].CHECK_IN_DATE;
          stayEnd = bkRows[0].CHECK_OUT_DATE;
        }
      }

      // Placeholder order below: checkOutDate, currentRoom, [availability params...]
      const params = [checkOutDate, currentRoom];
      let availabilityFilter;

      if (stayStart && stayEnd) {
        // DATE-BASED availability: a room is a valid transfer target if nothing is
        // booked over the transferred stay -- regardless of its current ROOM_STATUS
        // (a room left "dirty"/"cleaning" after the previous guest is still free for
        // a future range). The bookings in the way are checked below by the Move Rooms
        // rules, the same ones Edit uses, so both offer the same rooms.
        availabilityFilter = `
          AND (r.ROOM_STATUS IS NULL OR r.ROOM_STATUS NOT IN (3, 5))
          AND ${notOverdueSql('r')}`;
      } else {
        // Fallback when the booking's dates are unavailable: strict current status.
        availabilityFilter = `AND r.ROOM_STATUS = 1`;
      }

      const rooms = await queryDatabasePromise(`
        SELECT
          r.IDNo AS ROOM_ID,
          r.ROOM_NUMBER,
          r.ROOM_FLOOR,
          r.ROOM_STATUS,
          r.ROOM_BED,
          r.ROOM_VIEW,
          r.ROOM_MAX,
          r.ROOM_TYPE_ID,
          rt.NAME AS ROOM_TYPE,
          NULL AS ROOM_RATE,
          CASE
            WHEN b.CHECK_OUT_DATE = ? THEN 1
            ELSE 0
          END AS OCCUPANT_CHECK_OUT_TODAY
        FROM room r
        LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
        LEFT JOIN booking b ON r.IDNo = b.ROOM_ID AND b.ACTIVE = 1 AND b.BOOKING_STATUS = 'check-In'
        WHERE r.ACTIVE = 1
          AND r.IDNo != ?
          ${availabilityFilter}
          AND r.PROPERTY_ID = ?
        ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
      `, [...params, propertyId]);

      if (!(stayStart && stayEnd)) return rooms;
      const fit = await require('./roomMoveModel').checkRoomsFor({
        bookingId, roomIds: [...new Set(rooms.map((r) => Number(r.ROOM_ID)))], propertyId
      });
      return rooms.filter((r) => (fit.get(Number(r.ROOM_ID)) || []).length === 0);
    } catch (error) {
      throw error;
    }
  }

  // Get transfer logs for a specific booking
  static async getTransferLogsForBooking(bookingId) {
    try {
      const logs = await queryDatabasePromise(`
        SELECT 
          rtl.IDNo AS LogID,
          rtl.BOOKING_ID AS BookingID,
          rtl.OLD_ROOM_ID,
          oldRoom.ROOM_NUMBER AS OldRoomNumber,
          rtl.NEW_ROOM_ID,
          newRoom.ROOM_NUMBER AS NewRoomNumber,
          rtl.TRANSFER_DATE,
          u.FULLNAME AS MovedBy
        FROM room_transfer_logs rtl
        LEFT JOIN room oldRoom ON oldRoom.IDNo = rtl.OLD_ROOM_ID
        LEFT JOIN room newRoom ON newRoom.IDNo = rtl.NEW_ROOM_ID
        LEFT JOIN user_info u ON u.IDno = rtl.TRANSFERRED_BY
        WHERE rtl.BOOKING_ID = ?
        ORDER BY rtl.TRANSFER_DATE ASC
      `, [bookingId]);

      // Format the date like in hotelOLD
      return logs.map(log => ({
        ...log,
        FORMATTED_DATE: new Date(log.TRANSFER_DATE).toLocaleString('en-US', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true
        })
      }));
    } catch (error) {
      throw error;
    }
  }

  // Room transfer method
  // Moves a booking to another room (Dashboard "Transfer room"). The checks read first; the changes are one real
  // transaction (START TRANSACTION / COMMIT through the pool used to land on different connections).
  // newRoomPrice: the price of the remaining nights in the new room as confirmed in the transfer window
  // (helpers/roomTransferCharge.js); the difference becomes its own line. Without it the price stays.
  static async transferRoom(bookingId, oldRoomId, newRoomId, transferDate, userId = null, propertyId = null, newRoomPrice = null) {
    try {
      // Get booking details
      const bookingDetails = await queryDatabasePromise(`
        SELECT b.*, r.ROOM_NUMBER as OLD_ROOM_NUMBER, r2.ROOM_NUMBER as NEW_ROOM_NUMBER
        FROM booking b
        LEFT JOIN room r ON b.ROOM_ID = r.IDNo
        LEFT JOIN room r2 ON r2.IDNo = ?
        WHERE b.IDNo = ?
      `, [newRoomId, bookingId]);

      if (bookingDetails.length === 0) {
        throw new Error('Booking not found');
      }

      const booking = bookingDetails[0];

      // Check if new room is available
      const newRoomStatus = await queryDatabasePromise(`
        SELECT ROOM_STATUS, ROOM_NUMBER FROM room WHERE IDNo = ? AND ACTIVE = 1
      `, [newRoomId]);

      console.log('New room status check:', { newRoomId, newRoomStatus });

      if (newRoomStatus.length === 0) {
        throw new Error(`Room ${newRoomId} not found or not active`);
      }

      // Convert status to number for comparison (handle both string and number)
      const roomStatus = parseInt(newRoomStatus[0].ROOM_STATUS, 10);

      // Availability is DATE-BASED, and must match getAvailableRoomsForTransfer so the
      // picker and this action never disagree: block only a maintenance / Tenant room, or a
      // room with another booking in the way by the Move Rooms rules (RoomMoveModel.checkRoomsFor).
      // A merely "dirty"/"cleaning" room (status 4) is still a valid future target.
      if (roomStatus === 3) {
        throw new Error(`Room ${newRoomStatus[0].ROOM_NUMBER} is under maintenance.`);
      }
      if (roomStatus === 5) {
        throw new Error(`Room ${newRoomStatus[0].ROOM_NUMBER} is a Tenant room, so a booking cannot be moved there.`);
      }

      // the bookings in the way: the Move Rooms rules, as in the list above
      const fit = await require('./roomMoveModel').checkRoomsFor({
        bookingId, roomIds: [Number(newRoomId)], propertyId: propertyId || booking.PROPERTY_ID
      });
      const problems = fit.get(Number(newRoomId)) || [];
      if (problems.length > 0) {
        throw new Error(problems[0]);
      }

      const quote = await quoteRoomTransfer({ bookingId, newRoomId, transferDate, propertyId: propertyId || booking.PROPERTY_ID });
      if (!quote) throw new Error('Booking or new room not found');
      if (Number(quote.oldRoomId) !== Number(oldRoomId)) throw new Error('The booking is no longer in that room. Refresh the page.');

      const conn = await pool.promise().getConnection();
      try {
        await conn.beginTransaction();
        const [upd] = await conn.query(
          `UPDATE booking SET ROOM_ID = ?, TRANSFER = 1, TRANSFER_FROM = ?, EDITED_BY = ?, EDITED_DT = NOW()
            WHERE IDNo = ? AND ROOM_ID = ? AND ACTIVE = 1`,
          [newRoomId, oldRoomId, userId, bookingId, oldRoomId]
        );
        if (!upd.affectedRows) throw new Error('The booking is no longer in that room. Refresh the page.');
        await conn.query(
          `INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY)
           VALUES (?, ?, ?, ?, ?)`,
          [bookingId, oldRoomId, newRoomId, transferDate, userId]
        );
        await addRoomTransferLine(conn, { quote, newPart: newRoomPrice, userId });
        await conn.commit();
      } catch (txError) {
        await conn.rollback();
        throw txError;
      } finally {
        conn.release();
      }

      // A checked-in guest takes the status along: new room Occupied, the room they left Cleaning (dirty), not Available.
      // A reservation that is only moved changes no room. Every change is in the Activity Log.
      await followGuest({ bookingId, fromRoomId: oldRoomId, toRoomId: newRoomId, userId, via: 'Move room · Dashboard' });

      return true;
    } catch (error) {
      console.error('Error in transferRoom:', error);
      throw error;
    }
  }

  // Check late check-out room availability
  static async checkLateCheckRoom(roomId, checkoutDate, currentBookingId, propertyId) {
    try {
      const formattedCheckoutDate = new Date(checkoutDate).toISOString().split('T')[0];

      // Check if there's a booking for the same room on the checkout date
      const conflictingBookingQuery = `
        SELECT b.IDNo, b.CHECK_IN_DATE, b.BOOKING_STATUS, c.NAME AS CustomerName
        FROM booking b
        LEFT JOIN customer c ON b.CUSTOMER_ID = c.IDNo
        WHERE b.ROOM_ID = ? 
        AND DATE(b.CHECK_IN_DATE) = ?
        AND b.IDNo != ?
        AND b.ACTIVE = 1
      `;

      const conflictingBookings = await queryDatabasePromise(conflictingBookingQuery, [
        roomId, 
        formattedCheckoutDate, 
        currentBookingId
      ]);

      if (conflictingBookings.length > 0) {
        // Room change is required
        const availableRoomsQuery = `
          SELECT 
            r.IDNo AS ROOM_ID,
            r.ROOM_NUMBER,
            r.ROOM_FLOOR,
            rt.NAME AS ROOM_TYPE,
            NULL AS ROOM_RATE
          FROM room r
          LEFT JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          WHERE r.ACTIVE = 1
            AND r.ROOM_STATUS = 1
            AND r.IDNo != ?
            AND r.PROPERTY_ID = ?
          ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
        `;

        const availableRooms = await queryDatabasePromise(availableRoomsQuery, [roomId, propertyId]);

        return {
          needRoomChange: true,
          message: "A Regular Check-In is scheduled during your Late Check-Out. Please select a new room.",
          availableRooms: availableRooms
        };
      } else {
        // No room change needed
        return {
          needRoomChange: false,
          message: "Late Check-Out can be processed in the same room.",
          availableRooms: []
        };
      }
    } catch (error) {
      console.error("🚨 Error checking late check-out:", error);
      throw new Error("Failed to check Late Check-Out availability.");
    }
  }

  // Process late check-out
  static async processLateCheckout(currentRoomId, newRoomId, bookingId, lateCheckoutFee = 0, userId = null) {
    try {
      const fee = Math.max(0, parseFloat(lateCheckoutFee) || 0);

      // If a new room is chosen, transfer the guest
      if (newRoomId && newRoomId !== currentRoomId) {
        // Update booking table
        const transferQuery = `
          UPDATE booking
          SET ROOM_ID = ?, TRANSFER = 1
          WHERE IDNo = ? AND ACTIVE = 1
        `;
        await queryDatabasePromise(transferQuery, [newRoomId, bookingId]);

        // Log transfer in room_transfer_logs
        const logTransferQuery = `
          INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY)
          VALUES (?, ?, ?, NOW(), ?)
        `;
        await queryDatabasePromise(logTransferQuery, [bookingId, currentRoomId, newRoomId, userId]);

        // A checked-in guest takes the status along: new room Occupied, the room they left Cleaning (a reservation changes nothing)
        await followGuest({ bookingId, fromRoomId: currentRoomId, toRoomId: newRoomId, userId, via: 'Late check-out with a new room · Dashboard' });
      }

      // Update LATE_CHECKOUT = 1 and adjust CHECK_OUT_DATE to 23:00:00
      const updateBookingQuery = `
        UPDATE booking
        SET LATE_CHECKOUT = 1, CHECK_OUT_DATE = CONCAT(DATE(CHECK_OUT_DATE), ' 23:00:00')
        WHERE IDNo = ? AND ACTIVE = 1
      `;
      await queryDatabasePromise(updateBookingQuery, [bookingId]);

      // If Late Check-Out Fee applies, add to booking service
      const insertBookingServiceQuery = `
        INSERT INTO booking_service (BOOKING_ID, SERVICE_ID, QTY, TOTAL_COST, STATUS, ENCODED_BY, ENCODED_DT) 
        VALUES (?, 72, 1, ?, ?, ?, NOW())
      `;

      const status = fee > 0 ? 'unpaid' : 'paid';

      await queryDatabasePromise(insertBookingServiceQuery, [bookingId, fee, status, "System"]);

      if (fee > 0) {
        await queryDatabasePromise(
          `UPDATE billing SET LATE_CHECKOUT_CHARGE = ? WHERE BOOKING_ID = ? AND ACTIVE = 1`,
          [fee, bookingId]
        );
      }

      return { 
        success: true,
        lateCheckoutFee: fee,
        isFree: fee === 0
      };

    } catch (error) {
      throw error;
    }
  }

  // Check room availability for extension
  static async checkExtendRoom(roomId, checkoutDate, daysToExtend, propertyId) {
    try {
      // Calculate new checkout date
      const currentCheckout = new Date(checkoutDate);
      const newCheckout = new Date(currentCheckout);
      newCheckout.setDate(currentCheckout.getDate() + parseInt(daysToExtend));
      
      // Format dates for MySQL
      const formattedCurrentCheckout = currentCheckout.toISOString().slice(0, 19).replace('T', ' ');
      const formattedNewCheckout = newCheckout.toISOString().slice(0, 19).replace('T', ' ');
      
      // Check if current room is available for extension
      const roomAvailabilityQuery = `
        SELECT COUNT(*) as conflictingBookings
        FROM booking b
        JOIN room r ON b.ROOM_ID = r.IDNo
        WHERE r.IDNo = ?
        AND b.ACTIVE = 1
        AND b.BOOKING_STATUS = 'check-In'
        AND (
          (b.CHECK_IN_DATE < ? AND b.CHECK_OUT_DATE > ?) OR
          (b.CHECK_IN_DATE < ? AND b.CHECK_OUT_DATE > ?) OR
          (b.CHECK_IN_DATE >= ? AND b.CHECK_IN_DATE < ?)
        )
        AND b.IDNo != (SELECT IDNo FROM booking WHERE ROOM_ID = ? AND ACTIVE = 1 AND BOOKING_STATUS = 'check-In' LIMIT 1)
      `;
      
      const conflictingBookings = await queryDatabasePromise(roomAvailabilityQuery, [
        roomId, 
        formattedCurrentCheckout, formattedCurrentCheckout,
        formattedNewCheckout, formattedNewCheckout,
        formattedCurrentCheckout, formattedNewCheckout,
        roomId
      ]);
      
      const hasConflicts = conflictingBookings[0]?.conflictingBookings > 0;
      
      if (hasConflicts) {
        // Current room not available, find alternative rooms
        const availableRoomsQuery = `
          SELECT 
            r.IDNo AS ROOM_ID,
            r.ROOM_NUMBER,
            r.ROOM_FLOOR,
            rt.NAME AS ROOM_TYPE,
            NULL AS ROOM_RATE
          FROM room r
          JOIN room_type rt ON r.ROOM_TYPE_ID = rt.IDNo
          WHERE r.ACTIVE = 1
          AND r.ROOM_STATUS = 1
          AND r.IDNo != ?
          AND r.PROPERTY_ID = ?
          AND NOT EXISTS (
            SELECT 1 FROM booking b2
            WHERE b2.ROOM_ID = r.IDNo
            AND b2.ACTIVE = 1
            AND b2.BOOKING_STATUS = 'check-In'
            AND (
              (b2.CHECK_IN_DATE < ? AND b2.CHECK_OUT_DATE > ?) OR
              (b2.CHECK_IN_DATE < ? AND b2.CHECK_OUT_DATE > ?) OR
              (b2.CHECK_IN_DATE >= ? AND b2.CHECK_IN_DATE < ?)
            )
          )
          ORDER BY r.ROOM_FLOOR ASC, r.ROOM_NUMBER ASC
        `;

        const availableRooms = await queryDatabasePromise(availableRoomsQuery, [
          roomId,
          propertyId,
          formattedCurrentCheckout, formattedCurrentCheckout,
          formattedNewCheckout, formattedNewCheckout,
          formattedCurrentCheckout, formattedNewCheckout
        ]);
        
        return {
          currentRoomAvailable: false,
          availableRooms: availableRooms
        };
      } else {
        // Current room is available
        return {
          currentRoomAvailable: true,
          availableRooms: []
        };
      }
    } catch (error) {
      console.error('Error checking room availability for extension:', error);
      throw error;
    }
  }

  // Process stay extension
  static async extendStay(roomId, checkoutDate, daysToExtend, bookingId, newRoomId = null, cost = 0, userId = null) {
    try {
      // Calculate new checkout date
      const currentCheckout = new Date(checkoutDate);
      const newCheckout = new Date(currentCheckout);
      newCheckout.setDate(currentCheckout.getDate() + parseInt(daysToExtend));
      
      // Format dates for MySQL
      const formattedCurrentCheckout = currentCheckout.toISOString().slice(0, 19).replace('T', ' ');
      const formattedNewCheckout = newCheckout.toISOString().slice(0, 19).replace('T', ' ');
      
      // If room change is required
      if (newRoomId && newRoomId !== roomId) {
        // Update booking with new room and extended dates
        const updateBookingQuery = `
          UPDATE booking
          SET ROOM_ID = ?, 
              CHECK_OUT_DATE = ?,
              EXTENDED = 1,
              EXTENDED_DAYS = IFNULL(EXTENDED_DAYS, 0) + ?,
              TRANSFER = 1,
              EDITED_BY = 'System',
              EDITED_DT = NOW()
          WHERE IDNo = ? AND ACTIVE = 1
        `;
        
        await queryDatabasePromise(updateBookingQuery, [
          newRoomId, 
          formattedNewCheckout, 
          daysToExtend, 
          bookingId
        ]);
        
        // Log transfer
        const logTransferQuery = `
          INSERT INTO room_transfer_logs (BOOKING_ID, OLD_ROOM_ID, NEW_ROOM_ID, TRANSFER_DATE, TRANSFERRED_BY)
          VALUES (?, ?, ?, NOW(), ?)
        `;
        await queryDatabasePromise(logTransferQuery, [bookingId, roomId, newRoomId, userId]);
        
        // A checked-in guest takes the status along: new room Occupied, the room they left Cleaning (a reservation changes nothing)
        await followGuest({ bookingId, fromRoomId: roomId, toRoomId: newRoomId, userId, via: 'Extend stay with a new room · Dashboard' });
        
      } else {
        // Extend in same room
        const updateBookingQuery = `
          UPDATE booking
          SET CHECK_OUT_DATE = ?,
              EXTENDED = 1,
              EXTENDED_DAYS = IFNULL(EXTENDED_DAYS, 0) + ?
          WHERE IDNo = ? AND ACTIVE = 1
        `;
        
        await queryDatabasePromise(updateBookingQuery, [
          formattedNewCheckout, 
          daysToExtend, 
          bookingId
        ]);
      }
      
      // Insert extension record
      const insertExtensionQuery = `
        INSERT INTO booking_extension (
          BOOKING_ID, EXTEND_DATE, QTY, COST, PAYMENT_STATUS, ENCODED_BY
        ) VALUES (?, ?, ?, ?, 'unpaid', ?)
      `;
      
      await queryDatabasePromise(insertExtensionQuery, [
        bookingId, 
        new Date().toISOString().slice(0, 19).replace('T', ' '), 
        daysToExtend,
        cost,
        userId
      ]);
      await syncPerNightServices([bookingId]);   // extra bed: the added nights

      // Room was fully paid but extension is unpaid — reflect partial payment on billing
      await queryDatabasePromise(
        `UPDATE billing
         SET PAYMENT_STATUS = 'partial_paid'
         WHERE BOOKING_ID = ? AND ACTIVE = 1 AND PAYMENT_STATUS = 'paid'`,
        [bookingId]
      );
      
      return {
        success: true,
        newCheckoutDate: formattedNewCheckout,
        totalDays: daysToExtend
      };
      
    } catch (error) {
      console.error('Error processing stay extension:', error);
      throw error;
    }
  }

}


module.exports = DashboardModel;
