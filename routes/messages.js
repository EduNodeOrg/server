const express = require('express');
const Message = require('../models/Messages');
const router = express.Router();
const auth = require('../middleware/auth');
const messageController = require('../controllers/messages');

// All message routes require authentication and are scoped to the caller
router.use(auth);

// GET messages between sender and receiver
router.get('/', messageController.getMessages);

// POST a new message
router.post('/', messageController.createMessage);


router.get('/count', async (req, res) => {
  try {
    const { sender, receiver } = req.query;
    const email = await messageController.callerEmail(req);
    if (!email) return res.status(401).json({ error: 'User not found' });
    if (email !== sender && email !== receiver) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let query = {
      $or: [
        { senderEmail: receiver, receiverEmail: sender },
        { senderEmail: receiver, receiverEmail: sender },
      ],
    };

    // If the 'afterReset' query parameter is present and truthy, only consider messages sent after the reset
    if (req.query.afterReset) {
      query.createdAt = { $gt: new Date(req.query.afterReset) };
    }

    const messages = await Message.find(query);

    let count = 0;
    messages.forEach((message) => {
      count += message.messageCount;
    });

    res.status(200).json({ count });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});


router.get('/countAll/:sender', async (req, res) => {
  try {
    const sender = req.params.sender;
    const email = await messageController.callerEmail(req);
    if (!email) return res.status(401).json({ error: 'User not found' });
    if (email !== sender) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let query = {
      receiverEmail: sender
    };
    const messages = await Message.find(query);

    let count = 0;
    messages.forEach((message) => {
      count += message.messageCount;
    });

    res.status(200).json({ count });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.put('/reset', async (req, res) => {
  try {
    const { sender, receiver } = req.body;
    const email = await messageController.callerEmail(req);
    if (!email) return res.status(401).json({ error: 'User not found' });
    if (email !== sender && email !== receiver) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Update the message count to 0 for the specified users
    await Message.updateMany(
      {
        $or: [
          { senderEmail: receiver, receiverEmail: sender },
          { senderEmail: receiver, receiverEmail: sender },
        ],
      },
      { $set: { messageCount: 0 } }
    );

    res.status(200).json({ message: 'Message count reset successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
});


module.exports = router;
