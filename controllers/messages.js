const Message = require('../models/Messages');
const MessageNotif = require('../models/MessageNotif');
const User = require('../models/User');
const mg = require('../utils/mailgunClient');

// Resolve the caller's email from the JWT user id (requires `auth` middleware).
async function callerEmail(req) {
  const userId = req.user && (req.user.id || req.user._id);
  if (!userId) return null;
  const user = await User.findById(userId).select('email');
  return user ? user.email : null;
}

exports.callerEmail = callerEmail;

exports.getMessages = async (req, res) => {
  try {
    const { sender, receiver } = req.query;
    const email = await callerEmail(req);
    if (!email) return res.status(401).json({ error: 'User not found' });
    if (email !== sender && email !== receiver) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const messages = await Message.find({
      $or: [
        { senderEmail: sender, receiverEmail: receiver },
        { senderEmail: receiver, receiverEmail: sender },
      ],
    }).sort({ createdAt: 1 });

    // Format the timestamp for each message
    const formattedMessages = messages.map((message) => {
      return {
        ...message._doc,
        timestamp: message.getRelativeTime(),
      };
    });

    res.status(200).json({ messages: formattedMessages });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
};



// Create a new message
exports.createMessage = async (req, res) => {
  try {
    // The sender is always the authenticated caller — never trust the body
    const senderEmail = await callerEmail(req);
    if (!senderEmail) return res.status(401).json({ error: 'User not found' });
    const { receiverEmail, content,image  } = req.body;

    const newMessage = new Message({ senderEmail, receiverEmail, content,image  });

    const savedMessage = await newMessage.save();

    const newNotification = new MessageNotif({
      message: `You have a new Message from ${senderEmail} `,
      time: new Date(),
      receiver: receiverEmail,
      sender: senderEmail
    });
    await newNotification.save();
    console.log('Message notification saved !')
    const data = {
      from: 'hi@edunode.org',
      to: receiverEmail,
      subject: 'New Message!',
      text: `Hello! Your have a new message from ${senderEmail} on Edunode`
    };
    mg.messages.create(process.env.MAILGUN_DOMAIN || 'edunode.org', data, function (error, body) {
      if (error) {
        console.log('Error sending email:', error.message || error);
        // Don't crash the server, just log the error
      } else {
        console.log('Email sent successfully:', body);
      }
    });


    res.status(201).json({ message: savedMessage });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
};
