const express = require('express');
const MessageNotif = require('../models/MessageNotif');
const router = express.Router();
const auth = require('../middleware/auth');
const { callerEmail } = require('../controllers/messages');

router.use(auth);

router.post('/', async (req, res) => {
    try {
        const { receiver } = req.body;
        // The sender is always the authenticated caller
        const sender = await callerEmail(req);
        if (!sender) return res.status(401).json({ error: 'User not found' });
    const newNotification = new MessageNotif({
        message:  `You have a new Message from ${sender} `,
        time: new Date(),
        receiver: receiver,
        sender : sender
      });
      await newNotification.save();
      console.log('Message notification saved !')
      res.status(200).json({ message: 'Message notification saved successfully' });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Server error' });
    }
     
});

router.get("/:receiver", async (req, res) => {
    try {
      const receiver = req.params.receiver;
      const email = await callerEmail(req);
      if (!email) return res.status(401).json({ error: 'User not found' });
      if (email !== receiver) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      const notifications = await MessageNotif.find({ receiver });
      res.json(notifications);
    } catch (error) {
      res.status(500).json({ error: "Internal Server Error" });
    }
  });






module.exports = router;
