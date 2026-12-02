// ========================================
// ROOM CONTROLLER
// ========================================

const RoomModel = require('../models/roomModel');
const ActivityLogModel = require('../models/activityLogModel');
const { logActivity } = require('../utils/activityLogger');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const axios = require('axios');

// ---- Activity log of the Rooms menu ----
// The fields compared when a room is saved: [column, label in the log, how the value reads].
const ROOM_LOG_FIELDS = [
  ['ROOM_STATUS', 'Room Status', (v) => ActivityLogModel.roomStatusName(v)],
  ['ROOM_NUMBER', 'Room', (v) => `Room ${v}`],
  ['ROOM_TYPE_NAME', 'Room Type'],
  ['ROOM_MAX', 'Max Occupants', (v) => `${v} person(s)`],
  ['ROOM_BED', 'Beds', (v) => `${v} bed(s)`],
  ['ROOM_SIZE', 'Room Size'],
  ['ROOM_VIEW', 'View', (v) => ({ 1: 'Condo View', 2: 'Mountain View' }[v] || `View ${v}`)],
  ['ROOM_DESCRIPTION', 'Description']
];
// A room is Occupied only while a guest is checked in to it: that status comes from the check-in, never from this form.
const OCCUPIED_BY_CHECK_IN_ONLY = 'A room becomes Occupied only when a guest is checked in to it. Check the guest in from the booking.';
async function guestCheckedInTo(roomId) {
  const rows = await require('../config/database').queryDatabasePromise(
    "SELECT 1 FROM booking WHERE ROOM_ID = ? AND ACTIVE = 1 AND COALESCE(IS_CANCELLED, 0) = 0 AND BOOKING_STATUS = 'check-In' LIMIT 1", [roomId]);
  return rows.length > 0;
}
const readRoomForLog = (id, propertyId) => RoomModel.getRoomById(id, propertyId).catch(() => null);
const amenityKey = (list) => (list || []).map((a) => String((a && a.IDNo) || a)).sort().join(',');

// Never fails the room action itself.
function writeRoomLog(req, action, description, room, changes) {
  logActivity(req, {
    module: 'room',
    action,
    description,
    newData: { room: room || null, ...(changes && changes.length ? { changes } : {}) },
    propertyId: req.propertyId || null
  }).catch((error) => console.error('Room activity log failed:', error.message));
}

// "Room status changed - Room 301: Available -> Tenant" when the status changed, otherwise "Room edited - ...".
function logRoomUpdate(req, before, after, { amenities, photo } = {}) {
  if (!before || !after) return;
  const changes = [];
  for (const [column, label, read] of ROOM_LOG_FIELDS) {
    const from = before[column] ?? '';
    const to = after[column] ?? '';
    if (String(from) === String(to)) continue;
    const show = (v) => (v === '' ? '' : (read ? read(v) : String(v)));
    changes.push({ field: column, label, from: show(from), to: show(to) });
  }
  if (amenities !== undefined && amenityKey(before.AMENITIES) !== amenityKey(amenities)) {
    const names = (list) => (list || []).map((a) => a.NAME).filter(Boolean).join(', ');
    changes.push({ field: 'AMENITIES', label: 'Amenities', from: names(before.AMENITIES), to: names(after.AMENITIES) });
  }
  if (photo) changes.push({ field: 'ROOM_IMAGE', label: 'Photo', from: '', to: 'New photo' });
  if (!changes.length) return;   // saved without changing anything

  const status = changes.find((c) => c.field === 'ROOM_STATUS');
  const others = changes.filter((c) => c !== status).map((c) => c.label);
  const description = status
    ? `Room status changed — Room ${after.ROOM_NUMBER}: ${status.from} → ${status.to}${others.length ? ` (also edited: ${others.join(', ')})` : ''}`
    : `Room edited — Room ${after.ROOM_NUMBER}: ${others.join(', ')}`;
  writeRoomLog(req, status ? 'ROOM_STATUS_UPDATE' : 'ROOM_UPDATE', description, after.ROOM_NUMBER, changes);
}

// ---- Home Assistant integration (guest room relays: cleaning request / DND) ----
// Single source of truth for the URL/token/timeout instead of re-declaring them
// in every method below. A short timeout keeps a slow/unreachable HA box from
// hanging a request instead of failing fast.
const HOME_ASSISTANT_URL = 'http://124.105.224.223:8010';
const HA_TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiIxZWNmMDhkNTU5MDA0YzUyYmRiNmU0YTRmY2ZjMzJlNSIsImlhdCI6MTc1OTQ2NzM4OSwiZXhwIjoyMDc0ODI3Mzg5fQ.KbfztQqa68H6XWrkPlmvN5E45sIPHgLHg0bU-NHfwKI';
const HOME_ASSISTANT_TIMEOUT_MS = 5000;
const haRequestConfig = () => ({
  headers: { Authorization: `Bearer ${HA_TOKEN}` },
  timeout: HOME_ASSISTANT_TIMEOUT_MS
});

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = 'public/img/rooms';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, 'room-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  fileFilter: function (req, file, cb) {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  },
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  }
}).single('ROOM_IMAGE');

class RoomController {
  
  // ========================================
  // PAGE RENDERING
  // ========================================
  
  // Main room management page
  static async getRoomManagement(req, res) {
    try {
      // Get user from JWT token (following dashboard pattern)
      const user = req.user || null;
      const userId = user?.userId || null;
      const tabOrder = user?.TAB_ORDER || null;

      res.render('room/room-management', {
        title: 'Room Management',
        subTitle: 'Room Management',
        page: 'room-management',
        activePage: 'room',
        hideBreadcrumb: false,
        user,
        userId,
        tabOrder
      });

    } catch (error) {
      console.error('Error loading room management:', error);
      res.status(500).render('error/500', {
        title: 'Server Error',
        error: error
      });
    }
  }

  // ========================================
  // API ROUTES - ROOM CRUD
  // ========================================
  
  // Get all rooms
  static async getAllRooms(req, res) {
    try {
      const rooms = await RoomModel.getAllRooms(req.propertyId);
      res.json({
        success: true,
        data: rooms
      });
    } catch (error) {
      console.error('Error fetching rooms:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching rooms',
        error: error.message
      });
    }
  }

  // Get room by ID
  static async getRoomById(req, res) {
    try {
      const { id } = req.params;
      const room = await RoomModel.getRoomById(id, req.propertyId);
      
      if (room) {
        let hasGuest = false;
        try { hasGuest = String(room.ROOM_STATUS) === '2' && await guestCheckedInTo(room.IDNo); } catch (e) { /* the form just does not lock */ }
        res.json({
          success: true,
          data: { ...room, HAS_GUEST: hasGuest }
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Room not found'
        });
      }
    } catch (error) {
      console.error('Error fetching room:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching room',
        error: error.message
      });
    }
  }

  // Create new room
  static async createRoom(req, res) {
    upload(req, res, async function (err) {
      if (err) {
        return res.status(400).json({
          success: false,
          message: 'File upload error: ' + err.message
        });
      }

      try {
        const {
          ROOM_TYPE_ID,
          ROOM_NUMBER,
          ROOM_STATUS,
          ROOM_MAX,
          ROOM_BED,
          ROOM_SIZE,
          ROOM_VIEW,
          ROOM_DESCRIPTION,
          AMENITIES
        } = req.body;

        if (String(ROOM_STATUS) === '2') return res.status(400).json({ success: false, message: OCCUPIED_BY_CHECK_IN_ONLY });

        // A field the property does not use (property.HIDDEN_ROOM_FIELDS) is not asked for: it gets a neutral value.
        const hideField = typeof res.locals.hideRoomField === 'function' ? res.locals.hideRoomField : () => false;
        const roomMax = ROOM_MAX || (hideField('max_occupants') ? 4 : ROOM_MAX);
        const roomBed = hideField('bed_type') ? ((await RoomModel.bedForType(ROOM_TYPE_ID, req.propertyId)) || ROOM_BED || 1) : ROOM_BED;   // not asked: the category (King / Queen...) decides it
        const roomSize = ROOM_SIZE || (hideField('room_size') ? null : ROOM_SIZE);
        if (!ROOM_TYPE_ID || !ROOM_NUMBER || !ROOM_STATUS ||
            !roomMax || !roomBed || (!roomSize && !hideField('room_size')) || !ROOM_VIEW) {
          return res.status(400).json({
            success: false,
            message: 'All required fields must be provided'
          });
        }

        // Check if room number already exists (scoped to this property - the
        // same room number can exist independently at another property)
        const existingRoom = await RoomModel.getRoomByNumber(ROOM_NUMBER, req.propertyId);
        if (existingRoom) {
          return res.status(400).json({
            success: false,
            message: 'Room number already exists'
          });
        }

        // Get image filename if uploaded
        const ROOM_IMAGE = req.file ? req.file.filename : null;

        // Parse JSON strings
        const parsedAmenities = AMENITIES ? JSON.parse(AMENITIES) : [];

        const encodedBy = req.user ? req.user.userId : req.session.userId;

        const result = await RoomModel.createRoom(
          ROOM_TYPE_ID, ROOM_NUMBER, ROOM_STATUS,
          roomMax, roomBed, roomSize, ROOM_VIEW,
          ROOM_DESCRIPTION, ROOM_IMAGE, parsedAmenities, encodedBy, req.propertyId
        );
        
        if (result) {
          const added = await readRoomForLog(result, req.propertyId);
          writeRoomLog(req, 'ROOM_CREATE',
            `Room added — Room ${ROOM_NUMBER}${added && added.ROOM_TYPE_NAME ? ` (${added.ROOM_TYPE_NAME})` : ''}: ${ActivityLogModel.roomStatusName(ROOM_STATUS)}`,
            ROOM_NUMBER);
          res.json({
            success: true,
            message: 'Room created successfully',
            data: { id: result }
          });
        } else {
          res.status(500).json({
            success: false,
            message: 'Failed to create room'
          });
        }
      } catch (error) {
        console.error('Error creating room:', error);
        res.status(500).json({
          success: false,
          message: 'Error creating room',
          error: error.message
        });
      }
    });
  }

  // Update room
  static async updateRoom(req, res) {
    upload(req, res, async function (err) {
      if (err) {
        return res.status(400).json({
          success: false,
          message: 'File upload error: ' + err.message
        });
      }

      try {
        const {
          IDNo,
          ROOM_TYPE_ID,
          ROOM_NUMBER,
          ROOM_STATUS,
          ROOM_MAX,
          ROOM_BED,
          ROOM_SIZE,
          ROOM_VIEW,
          ROOM_DESCRIPTION,
          AMENITIES
        } = req.body;

        const hideField = typeof res.locals.hideRoomField === 'function' ? res.locals.hideRoomField : () => false;
        const roomMax = ROOM_MAX || (hideField('max_occupants') ? 4 : ROOM_MAX);
        const roomBed = hideField('bed_type') ? ((await RoomModel.bedForType(ROOM_TYPE_ID, req.propertyId)) || ROOM_BED || 1) : ROOM_BED;   // not asked: the category (King / Queen...) decides it
        const roomSize = ROOM_SIZE || (hideField('room_size') ? null : ROOM_SIZE);
        if (!IDNo || !ROOM_TYPE_ID || !ROOM_NUMBER || !ROOM_STATUS ||
            !roomMax || !roomBed || (!roomSize && !hideField('room_size')) || !ROOM_VIEW) {
          return res.status(400).json({
            success: false,
            message: 'All required fields must be provided'
          });
        }

        // Check if room number already exists for other rooms (scoped to this
        // property - the same room number can exist independently at another property)
        const existingRoom = await RoomModel.getRoomByNumber(ROOM_NUMBER, req.propertyId);
        if (existingRoom && existingRoom.IDNo != IDNo) {
          return res.status(400).json({
            success: false,
            message: 'Room number already exists'
          });
        }

        // Get image filename if uploaded
        const ROOM_IMAGE = req.file ? req.file.filename : null;

        // Parse JSON strings
        const parsedAmenities = AMENITIES ? JSON.parse(AMENITIES) : [];

        const editedBy = req.user ? req.user.userId : req.session.userId;

        const before = await readRoomForLog(IDNo, req.propertyId);
        // Occupied cannot be set here, and a room with a guest checked in cannot be taken out of Occupied here (check the guest out instead)
        const wasOccupied = !!before && String(before.ROOM_STATUS) === '2';
        if (String(ROOM_STATUS) === '2' && !wasOccupied) return res.status(400).json({ success: false, message: OCCUPIED_BY_CHECK_IN_ONLY });
        if (wasOccupied && String(ROOM_STATUS) !== '2' && await guestCheckedInTo(IDNo)) {
          return res.status(400).json({ success: false, message: 'A guest is checked in to this room, so its status cannot be changed here. Check the guest out first.' });
        }
        const result = await RoomModel.updateRoom(
          IDNo, ROOM_TYPE_ID, ROOM_NUMBER, ROOM_STATUS,
          roomMax, roomBed, roomSize, ROOM_VIEW,
          ROOM_DESCRIPTION, ROOM_IMAGE, parsedAmenities, editedBy, req.propertyId
        );
        
        if (result) {
          logRoomUpdate(req, before, await readRoomForLog(IDNo, req.propertyId), { amenities: parsedAmenities, photo: !!ROOM_IMAGE });
          res.json({
            success: true,
            message: 'Room updated successfully'
          });
        } else {
          res.status(404).json({
            success: false,
            message: 'Room not found'
          });
        }
      } catch (error) {
        console.error('Error updating room:', error);
        res.status(500).json({
          success: false,
          message: 'Error updating room',
          error: error.message
        });
      }
    });
  }



  // Delete room
  static async deleteRoom(req, res) {
    try {
      const { id } = req.params;
      const editedBy = req.user ? req.user.userId : req.session.userId;
      const before = await readRoomForLog(id, req.propertyId);
      const result = await RoomModel.deleteRoom(id, editedBy, req.propertyId);

      if (result) {
        const number = before ? before.ROOM_NUMBER : id;
        writeRoomLog(req, 'ROOM_DELETE', `Room deleted — Room ${number}`, number);
        res.json({
          success: true,
          message: 'Room deleted successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Room not found'
        });
      }
    } catch (error) {
      console.error('Error deleting room:', error);
      res.status(500).json({
        success: false,
        message: 'Error deleting room',
        error: error.message
      });
    }
  }

  // ========================================
  // ROOM TYPE CRUD OPERATIONS
  // ========================================
  
  // Get room type by ID
  static async getRoomTypeById(req, res) {
    try {
      const { id } = req.params;
      const roomType = await RoomModel.getRoomTypeById(id, req.propertyId);
      
      if (roomType) {
        res.json({
          success: true,
          data: roomType
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Room type not found'
        });
      }
    } catch (error) {
      console.error('Error fetching room type:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching room type',
        error: error.message
      });
    }
  }

  // Create room type
  static async createRoomType(req, res) {
    try {
      console.log('Received request body:', req.body);
      const { NAME, DESCRIPTION } = req.body;

      if (!NAME) {
        return res.status(400).json({
          success: false,
          message: 'Name is required'
        });
      }

      const encodedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.createRoomType(NAME, DESCRIPTION, encodedBy, req.propertyId);
      
      if (result) {
        res.json({
          success: true,
          message: 'Room type created successfully',
          data: { id: result }
        });
      } else {
        res.status(500).json({
          success: false,
          message: 'Failed to create room type'
        });
      }
    } catch (error) {
      console.error('Error creating room type:', error);
      res.status(500).json({
        success: false,
        message: 'Error creating room type',
        error: error.message
      });
    }
  }

  // Update room type
  static async updateRoomType(req, res) {
    try {
      const { IDNo, NAME, DESCRIPTION } = req.body;

      if (!IDNo || !NAME) {
        return res.status(400).json({
          success: false,
          message: 'ID and name are required'
        });
      }

      const editedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.updateRoomType(IDNo, NAME, DESCRIPTION, editedBy, req.propertyId);
      
      if (result) {
        res.json({
          success: true,
          message: 'Room type updated successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Room type not found'
        });
      }
    } catch (error) {
      console.error('Error updating room type:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating room type',
        error: error.message
      });
    }
  }

  // Delete room type
  static async deleteRoomType(req, res) {
    try {
      const { id } = req.params;
      const editedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.deleteRoomType(id, editedBy, req.propertyId);
      
      if (result) {
        res.json({
          success: true,
          message: 'Room type deleted successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Room type not found'
        });
      }
    } catch (error) {
      console.error('Error deleting room type:', error);
      res.status(500).json({
        success: false,
        message: 'Error deleting room type',
        error: error.message
      });
    }
  }

  // ========================================
  // AMENITY CRUD OPERATIONS
  // ========================================
  
  // Get amenity by ID
  static async getAmenityById(req, res) {
    try {
      const { id } = req.params;
      const amenity = await RoomModel.getAmenityById(id);
      
      if (amenity) {
        res.json({
          success: true,
          data: amenity
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Amenity not found'
        });
      }
    } catch (error) {
      console.error('Error fetching amenity:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching amenity',
        error: error.message
      });
    }
  }

  // Create amenity
  static async createAmenity(req, res) {
    try {
      const { NAME, DESCRIPTION, IS_PAID, COST, AVAILABILITY } = req.body;
      
      if (!NAME || !IS_PAID || !AVAILABILITY) {
        return res.status(400).json({
          success: false,
          message: 'Name, type and availability are required'
        });
      }

      const encodedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.createAmenity(NAME, DESCRIPTION, IS_PAID, COST, AVAILABILITY, encodedBy);
      
      if (result) {
        res.json({
          success: true,
          message: 'Amenity created successfully',
          data: { id: result }
        });
      } else {
        res.status(500).json({
          success: false,
          message: 'Failed to create amenity'
        });
      }
    } catch (error) {
      console.error('Error creating amenity:', error);
      res.status(500).json({
        success: false,
        message: 'Error creating amenity',
        error: error.message
      });
    }
  }

  // Update amenity
  static async updateAmenity(req, res) {
    try {
      const { IDNo, NAME, DESCRIPTION, IS_PAID, COST, AVAILABILITY } = req.body;
      
      if (!IDNo || !NAME || !IS_PAID || !AVAILABILITY) {
        return res.status(400).json({
          success: false,
          message: 'ID, name, type and availability are required'
        });
      }

      const editedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.updateAmenity(IDNo, NAME, DESCRIPTION, IS_PAID, COST, AVAILABILITY, editedBy);
      
      if (result) {
        res.json({
          success: true,
          message: 'Amenity updated successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Amenity not found'
        });
      }
    } catch (error) {
      console.error('Error updating amenity:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating amenity',
        error: error.message
      });
    }
  }

  // Delete amenity
  static async deleteAmenity(req, res) {
    try {
      const { id } = req.params;
      const editedBy = req.user ? req.user.userId : req.session.userId;
      const result = await RoomModel.deleteAmenity(id, editedBy);
      
      if (result) {
        res.json({
          success: true,
          message: 'Amenity deleted successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Amenity not found'
        });
      }
    } catch (error) {
      console.error('Error deleting amenity:', error);
      res.status(500).json({
        success: false,
        message: 'Error deleting amenity',
        error: error.message
      });
    }
  }

  // ========================================
  // DROPDOWN DATA
  // ========================================
  
  // Get room types for dropdown
  static async getRoomTypes(req, res) {
    try {
      const roomTypes = await RoomModel.getRoomTypes(req.propertyId);
      res.json({
        success: true,
        data: roomTypes
      });
    } catch (error) {
      console.error('Error fetching room types:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching room types',
        error: error.message
      });
    }
  }

  // Get amenities for dropdown
  static async getAmenities(req, res) {
    try {
      const amenities = await RoomModel.getAmenities();
      res.json({
        success: true,
        data: amenities
      });
    } catch (error) {
      console.error('Error fetching amenities:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching amenities',
        error: error.message
      });
    }
  }

  // Get all amenities for dropdown
  static async getAllAmenities(req, res) {
    try {
      const amenities = await RoomModel.getAllAmenities();
      res.json({
        success: true,
        data: amenities
      });
    } catch (error) {
      console.error('Error fetching all amenities:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching all amenities',
        error: error.message
      });
    }
  }

  // Get seasons for seasonal pricing
  static async getSeasons(req, res) {
    try {
      const seasons = await RoomModel.getSeasons();
      res.json(seasons);
    } catch (error) {
      console.error('Error fetching seasons:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching seasons',
        error: error.message
      });
    }
  }

  // ========================================
  // API ROUTES - SEASON CRUD
  // ========================================
  
  // Get all seasons
  static async getAllSeasons(req, res) {
    try {
      const seasons = await RoomModel.getAllSeasons();
      res.json({
        success: true,
        data: seasons
      });
    } catch (error) {
      console.error('Error fetching seasons:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching seasons',
        error: error.message
      });
    }
  }

  // Get season by ID
  static async getSeasonById(req, res) {
    try {
      const { id } = req.params;
      const season = await RoomModel.getSeasonById(id);
      
      if (season) {
        res.json({
          success: true,
          data: season
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Season not found'
        });
      }
    } catch (error) {
      console.error('Error fetching season:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching season',
        error: error.message
      });
    }
  }

  // Create season
  static async createSeason(req, res) {
    try {
      const { NAME, START_DATE, END_DATE, ACTIVE } = req.body;
      const encodedBy = req.user ? req.user.userId : null;

      if (!encodedBy) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not logged in' 
        });
      }

      const result = await RoomModel.createSeason(NAME, START_DATE, END_DATE, ACTIVE, encodedBy);

      res.json({
        success: true,
        message: 'Season created successfully',
        data: { id: result }
      });
    } catch (error) {
      console.error('Error creating season:', error);
      res.status(500).json({
        success: false,
        message: 'Error creating season',
        error: error.message
      });
    }
  }

  // Update season
  static async updateSeason(req, res) {
    try {
      const { IDNo, NAME, START_DATE, END_DATE, ACTIVE } = req.body;
      const encodedBy = req.user ? req.user.userId : null;

      if (!encodedBy) {
        return res.status(400).json({ 
          success: false, 
          message: 'User is not logged in' 
        });
      }

      const result = await RoomModel.updateSeason(IDNo, NAME, START_DATE, END_DATE, ACTIVE, encodedBy);

      if (result) {
        res.json({
          success: true,
          message: 'Season updated successfully'
        });
      } else {
        res.status(404).json({
          success: false,
          message: 'Season not found'
        });
      }
    } catch (error) {
      console.error('Error updating season:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating season',
        error: error.message
      });
    }
  }

  // ========================================
  // ROOM CONTROL FUNCTIONALITY
  // ========================================

  // Get room control status by room number
  static async getRoomControlStatus(req, res) {
    try {
      const { roomNumber } = req.params;
      
      if (!roomNumber) {
        return res.status(400).json({
          success: false,
          message: 'Room number is required'
        });
      }

      const room = await RoomModel.getRoomByNumber(roomNumber, req.propertyId);

      if (!room) {
        return res.status(404).json({
          success: false,
          message: 'Room not found'
        });
      }

      // Get current booking for this room
      const currentBooking = await RoomModel.getCurrentBookingByRoom(roomNumber, req.propertyId);
      
      const roomControlData = {
        roomId: room.IDNo,
        roomNumber: room.ROOM_NUMBER,
        roomType: room.ROOM_TYPE_NAME,
        roomStatus: room.ROOM_STATUS,
        maintenanceStatus: room.ROOM_MAINTENANCE_STATUS,
        currentGuest: currentBooking ? currentBooking.CUSTOMER_NAME : null,
        checkInDate: currentBooking ? currentBooking.CHECK_IN_DATE : null,
        checkOutDate: currentBooking ? currentBooking.CHECK_OUT_DATE : null,
        isOccupied: room.ROOM_STATUS === 'Occupied',
        isMaintenance: room.ROOM_MAINTENANCE_STATUS === 'Under Maintenance',
        timestamp: new Date().toISOString()
      };

      res.json({
        success: true,
        data: roomControlData
      });
    } catch (error) {
      console.error('Error fetching room control status:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching room control status',
        error: error.message
      });
    }
  }

  // Update room control settings (Do Not Disturb, Cleaning, etc.)
  static async updateRoomControlSettings(req, res) {
    try {
      const { roomNumber, settings } = req.body;
      
      if (!roomNumber || !settings) {
        return res.status(400).json({
          success: false,
          message: 'Room number and settings are required'
        });
      }

      const { doNotDisturb, cleaning, mood, curtain, sound, ac, light } = settings;
      
      // Update room control settings in database
      const result = await RoomModel.updateRoomControlSettings(roomNumber, {
        doNotDisturb: doNotDisturb || false,
        cleaning: cleaning || false,
        mood: mood || null,
        curtain: curtain || null,
        sound: sound || null,
        ac: ac || null,
        light: light || null,
        lastUpdated: new Date().toISOString()
      });

      if (result) {
        res.json({
          success: true,
          message: 'Room control settings updated successfully',
          data: result
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Failed to update room control settings'
        });
      }
    } catch (error) {
      console.error('Error updating room control settings:', error);
      res.status(500).json({
        success: false,
        message: 'Error updating room control settings',
        error: error.message
      });
    }
  }

  // Get room control history
  static async getRoomControlHistory(req, res) {
    try {
      const { roomNumber, limit = 50 } = req.query;
      
      if (!roomNumber) {
        return res.status(400).json({
          success: false,
          message: 'Room number is required'
        });
      }

      const history = await RoomModel.getRoomControlHistory(roomNumber, parseInt(limit));
      
      res.json({
        success: true,
        data: history
      });
    } catch (error) {
      console.error('Error fetching room control history:', error);
      res.status(500).json({
        success: false,
        message: 'Error fetching room control history',
        error: error.message
      });
    }
  }

  // Emergency room control (override all settings)
  static async emergencyRoomControl(req, res) {
    try {
      const { roomNumber, action, reason } = req.body;
      
      if (!roomNumber || !action) {
        return res.status(400).json({
          success: false,
          message: 'Room number and action are required'
        });
      }

      const result = await RoomModel.emergencyRoomControl(roomNumber, action, reason);
      
      if (result) {
        res.json({
          success: true,
          message: `Emergency ${action} activated for room ${roomNumber}`,
          data: result
        });
      } else {
        res.status(400).json({
          success: false,
          message: 'Failed to activate emergency control'
        });
      }
    } catch (error) {
      console.error('Error activating emergency room control:', error);
      res.status(500).json({
        success: false,
        message: 'Error activating emergency room control',
        error: error.message
      });
    }
  }

  // ========================================
  // HOME ASSISTANT INTEGRATION METHODS
  // ========================================

  // Toggle cleaning relay (switch.relay_1)
  static async toggleCleaning(req, res) {
    try {
      const { action } = req.body;

      // Get current state of cleaning relay
      const currentStateResponse = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_1`, haRequestConfig());

      const currentState = currentStateResponse.data.state;

      // Determine action to take
      let newState;
      if (action === 'ON' || action === 'turn_on') {
        newState = 'on';
      } else if (action === 'OFF' || action === 'turn_off') {
        newState = 'off';
      } else {
        // Toggle current state
        newState = currentState === 'on' ? 'off' : 'on';
      }

      const service = newState === 'on' ? 'turn_on' : 'turn_off';

      // Call Home Assistant service
      const response = await axios.post(`${HOME_ASSISTANT_URL}/api/services/switch/${service}`, {
        entity_id: 'switch.relay_1'
      }, haRequestConfig());

      if (response.status === 200) {
        // Emit socket event to notify housekeeping clients of guest action
        const io = req.app.get('io');
        if (io) {
          const socketData = {
            roomNumber: '304', // Default room with guest control - you can extend this to be dynamic
            action: newState === 'on' ? 'request_cleaning' : 'cancel_cleaning',
            newState: newState.toUpperCase(),
            totalRequests: newState === 'on' ? 1 : 0,
            timestamp: new Date().toISOString(),
            source: 'guest_control'
          };
          
          io.emit('guest-cleaning-toggle', socketData);
          console.log(`🚪 Socket.IO: Guest cleaning toggle emitted - Room 304 ${socketData.action}`);
        }

        res.json({
          success: true,
          newState: newState.toUpperCase(),
          message: `Cleaning relay ${newState.toUpperCase()}`
        });
      } else {
        throw new Error(`Failed to toggle cleaning relay`);
      }
    } catch (error) {
      console.error('Error toggling cleaning:', error.message);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Get cleaning relay status
  static async getCleaningStatus(req, res) {
    try {
      const response = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_1`, haRequestConfig());

      res.json({
        success: true,
        state: response.data.state.toUpperCase()
      });
    } catch (error) {
      console.error('Error getting cleaning status:', error.message);
      // 200 (not 500): the caller (dashboard.ejs) already treats this as a
      // best-effort, silently-ignored check via data.success - a 500 here
      // just makes the browser log a bright red network error on every page
      // load whenever the Home Assistant device isn't reachable (e.g.
      // developing outside the hotel's local network), for a failure the
      // app already handles gracefully either way.
      res.json({
        success: false,
        error: error.message
      });
    }
  }

  // Toggle DND relay (switch.relay_4)
  static async toggleDND(req, res) {
    try {
      const { action } = req.body;

      // Get current state of DND relay
      const currentStateResponse = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_4`, haRequestConfig());

      const currentState = currentStateResponse.data.state;

      // Determine action to take
      let newState;
      if (action === 'ON' || action === 'turn_on') {
        newState = 'on';
      } else if (action === 'OFF' || action === 'turn_off') {
        newState = 'off';
      } else {
        // Toggle current state
        newState = currentState === 'on' ? 'off' : 'on';
      }

      const service = newState === 'on' ? 'turn_on' : 'turn_off';

      // Call Home Assistant service
      const response = await axios.post(`${HOME_ASSISTANT_URL}/api/services/switch/${service}`, {
        entity_id: 'switch.relay_4'
      }, haRequestConfig());

      if (response.status === 200) {
        res.json({
          success: true,
          newState: newState.toUpperCase(),
          message: `DND relay ${newState.toUpperCase()}`
        });
      } else {
        throw new Error(`Failed to toggle DND relay`);
      }
    } catch (error) {
      console.error('Error toggling DND:', error.message);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Get DND relay status
  static async getDNDStatus(req, res) {
    try {
      const response = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_4`, haRequestConfig());

      res.json({
        success: true,
        state: response.data.state.toUpperCase()
      });
    } catch (error) {
      console.error('Error getting DND status:', error.message);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Get all rooms cleaning status for housekeeping
  static async getAllRoomsCleaningStatus(req, res) {
    try {
      // Check cleaning relay status (switch.relay_1)
      const cleaningResponse = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_1`, haRequestConfig());

      // Check DND relay status (switch.relay_4)
      const dndResponse = await axios.get(`${HOME_ASSISTANT_URL}/api/states/switch.relay_4`, haRequestConfig());

      // Prepare response data
      const cleaningStatus = cleaningResponse.data.state;
      const dndStatus = dndResponse.data.state;
      
      // Check which rooms need cleaning 
      const roomsNeedingCleaning = [];
      
      // Check if cleaning relay is ON and no DND is active
      if (cleaningStatus === 'on' && dndStatus === 'off') {
        // TODO: In future, integrate with device mapping table to get exact room ID
        // For now, return Room 304 since that's the room with the guest control app
        // Add room 304 to the list since cleaning relay is ON
        roomsNeedingCleaning.push({
          roomNumber: '304', // Room with guest control app
          needsCleaning: true,
          cleaningRequestTime: new Date().toISOString(),
          source: 'Guest Request (switch.relay_1)',
          relayStatus: cleaningStatus,
          dndStatus: dndStatus
        });
        
        console.log(`🏠 Cleaning requested detected for Room 304 - Cleaning Relay: ${cleaningStatus}, DND Relay: ${dndStatus}`);
      } else {
        console.log(`🏠 No cleaning requests - Cleaning Relay: ${cleaningStatus}, DND Relay: ${dndStatus}`);
      }
      
      res.json({
        success: true,
        data: {
          roomsNeedingCleaning,
          totalCleaningRequests: roomsNeedingCleaning.length,
          cleaningRelayStatus: cleaningStatus.toUpperCase(),
          dndRelayStatus: dndStatus.toUpperCase(),
          lastUpdated: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting all rooms cleaning status:', error.message);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

  // Mark room as cleaned and turn off cleaning relay
  static async markRoomCleaned(req, res) {
    try {
      const { roomNumber } = req.body;

      // Turn OFF cleaning relay (switch.relay_1)
      const response = await axios.post(`${HOME_ASSISTANT_URL}/api/services/switch/turn_off`, {
        entity_id: 'switch.relay_1'
      }, haRequestConfig());

      if (response.status === 200) {
        // Emit socket event to notify all housekeeping clients
        const io = req.app.get('io');
        if (io) {
          io.emit('cleaning-status-update', {
            roomNumber,
            action: 'cleaned',
            cleaningRelayStatus: 'OFF',
            totalRequests: 0,
            timestamp: new Date().toISOString()
          });
          console.log(`🔔 Socket.IO: Cleaning status update emitted for Room ${roomNumber}`);
        }

        res.json({
          success: true,
          message: `Room ${roomNumber} marked as cleaned`,
          roomNumber,
          cleaningRelayStatus: 'OFF',
          cleanedAt: new Date().toISOString()
        });
      } else {
        throw new Error(`Failed to turn off cleaning relay for room ${roomNumber}`);
      }
    } catch (error) {
      console.error('Error marking room as cleaned:', error.message);
      res.status(500).json({
        success: false,
        error: error.message
      });
    }
  }

}

module.exports = RoomController; 