const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const dotenv = require('dotenv');
const jwt = require("jsonwebtoken");
const auth = require("../middleware/auth");
const cors = require("cors");
// Load User model
const EmailUser = require('../models/EmailUser');
const User = require('../models/User');
const GoogleUser = require('../models/GoogleUser');
const TwitterUser = require('../models/TwitterUser');
dotenv.config({ path: './config/config.env' });
const Notification = require("../models/Notification");
const mg = require('../utils/mailgunClient');
const requireAdmin = require('../middleware/requireAdmin');
const findUserById = require('../utils/findUserById');

// Roles a non-admin user may assign to themselves (matches the preferences UI).
const SELF_ASSIGNABLE_ROLES = ['Student', 'Learner', 'Teacher', 'University'];
// Fields that must never be exposed in API responses.
const PRIVATE_FIELDS = '-password -pkey -confirmationCode';

async function getCaller(req) {
  const userId = req.user && (req.user.id || req.user._id);
  if (!userId) return null;
  return findUserById(userId);
}

const isAdminUser = (user) => user && String(user.role).toLowerCase() === 'admin';

// Gate for routes that mutate a user identified by body.email: the caller must
// be that user, unless they are an admin.
async function selfOrAdmin(req, res, next) {
  try {
    const caller = await getCaller(req);
    if (!caller) return res.status(401).json({ msg: 'Invalid token user' });
    if (!isAdminUser(caller) && caller.email !== req.body.email) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

// Gate for routes that act on the user identified by req.params.userId: the
// caller must be that user, unless they are an admin.
async function selfOrAdminParam(req, res, next) {
  try {
    const caller = await getCaller(req);
    if (!caller) return res.status(401).json({ msg: 'Invalid token user' });
    if (!isAdminUser(caller)) {
      const target = await User.findById(req.params.userId).select('email');
      if (!target || target.email !== caller.email) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}



// register email user

router.post("/", async (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*')
  // validation 1
  const { email, password } = req.body;
  if (!email) {
    return res.status(400).json({ msg: "Email is required" })
  }

  if (!password) {
    return res.status(400).json({ msg: "Password is required" })
  }

  // validation 2 - check for existing 

  try {

    let user = await User.findOne({ email }, { sparse: true })
      .then(user => {
        const confirmationCode = req.body.confirmationCode
        const email = req.body.email

        if (user) return res.status(400).json({ user, msg: "User already exists" });


        const newUser = new User({
          email,
          password,
          confirmationCode,
        });



        // create salt and hash

        bcrypt.genSalt(10, (err, salt) => {
          bcrypt.hash(newUser.password, salt, (err, hash) => {
            // [SECURITY] Sensitive value logging removed
            if (err) throw err;
            newUser.password = hash;

            // store to mongodb .then(console.log("saved to mongodb"))
            EmailUser.create(newUser).then(console.log("saved to mongodb"))

              .then(user => {

                jwt.sign(
                  { id: user.id }, process.env.JWT_SECRET,
                  { expiresIn: 3600 },
                  (err, token) => {
                    if (err) throw err;
                    res.json({
                      token,
                      user,
                      user: {
                        id: user.id,
                        email: user.email,
                        confirmationCode: user.confirmationCode
                      }
                    });
                  }
                );
                console.log(user)
              }).catch((err) => { console.log(err) });

          })
        })

      })

  } catch (error) {
    console.log(error)
  }
  next()
});


// get users
router.get('/user', auth, (req, res) => {
  const email = req.query.email; // Access the email value from query parameters
  User.findOne({ email }).select(PRIVATE_FIELDS)
    .then(users => res.json(users))
    .catch(err => res.status(400).json('Error: ' + err));
});

// Define a route to get the user ID based on the email
router.get('/user/:email', auth, async (req, res) => {
  try {
    const { email } = req.params;
    const user = await User.findOne({ email }).select(PRIVATE_FIELDS);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Return the user ID
    res.json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
  }
});

router.get('/userByid/:id', auth, async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findById(id).select(PRIVATE_FIELDS);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Return the user
    res.json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server Error' });
  }
});
// get users
router.get("/googleusers", auth, (req, res) => {
  GoogleUser.findOne({ id: "_id" }).select(PRIVATE_FIELDS)
    .then(users => res.json(users))
    .catch(err => res.status(400).json("Error: " + err));
});
// get users
router.get("/all", auth, requireAdmin, async (req, res) => {
  try {
      const users = await User.find().select(PRIVATE_FIELDS);
      res.json(users);
  } catch (error) {
      console.error(error);
      res.status(500).send("Server Error");
  }
});

// update user verification status

router.put("/update", auth, selfOrAdmin, (req, res) => {
  const { email } = req.body;
  User.updateOne(
    { "email": email },
    { "isVerified": true }
  )
    .then(users => res.json(users))
    .catch(err => res.status(400).json("Error: " + err));

})

// put username

router.put("/username", auth, selfOrAdmin, (req, res) => {
  const { email } = req.body;
  const { username } = req.body

  User.updateOne({ "email": email }, { "userName": username })
    .then(() => {
      res.send({
        userName: username
      });
    }
    )
    .catch(err => res.status(400).json("Error: " + err));

})

// put user account

router.put("/useraccount", auth, selfOrAdmin, (req, res) => {
  const { email } = req.body;
  const { userName } = req.body;
  const { pkey } = req.body

  User.updateOne(
    { "email": email },
    { $set: { "userName": userName, "pkey": pkey } }

  )
    .then(() => {
      res.send({
        email: email,
        name: userName,
        pkey: pkey
      });

    }
    )
    .catch(err => res.status(400).json("Error: " + err));

  console.log("hi")

})

// put user course

router.put("/courses", auth, selfOrAdmin, (req, res) => {
  const { email } = req.body;
  const courseOneDone = true

  if (!email) {
    return res.status(400).json({ msg: "Email is required" });
  }

  User.updateOne({ email: email }, { courseOneDone: courseOneDone })
    .then(() => {
      res.send({
        email: email,
        courseOneDone: courseOneDone,
      });
    })
    .catch((err) => res.status(400).json("Error: " + err));

})



// get Username

router.get("/username", auth, (req, res) => {
  const { email } = req.body;
  User.findOne({ "email": email })
    .then((user) => {
      res.send({
        userName: user.userName
      });
    }
    )
    .catch(err => res.status(400).json("Error: " + err));

})

// put google pkey

router.put("/googlepk", auth, selfOrAdmin, async (req, res) => {
  const { email, pkey } = req.body;

  GoogleUser.updateOne({ "email": email }, { $set: { "pkey": pkey } })
    .then(() => {
      res.send({
        email: email,
        pkey: pkey,
      });

    }
    )
    .catch(err => res.status(400).json("Error: " + err));





})


// Register and login google user

router.post("/google", async (req, res, next) => {
  // const courseOneDone = false
  // validation 1
  const { email, lastName, fistName, googleId, googleProfilePic, userName, pkey } = req.body;
  const newUser = {
    email,
    lastName,
    fistName,
    googleId,
    googleProfilePic,
    userName,
    pkey

  };
  // if (!email) {
  //   return res.status(400).json({ msg: "Email is required" })
  // }

  try {
    let user = await GoogleUser.findOne({ email: email })
    if (user) {

      res.send({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isVerified: user.isVerified,
          userName: user.userName,
          googleProfilePic: user.googleProfilePic,
          courseOneDone: user.courseOneDone,
          pkey: user.pkey
        },
      });
    } else {
      user = await GoogleUser.create(newUser)

      res.send({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isVerified: user.isVerified,
          userName: user.userName,
          googleProfilePic: user.googleProfilePic,
          courseOneDone: user.courseOneDone,
          pkey: ""
        },
      });

    }

  } catch (err) {
    console.error(err)
  }
  next()
});

// Register and login twitter user

router.post("/twitter", async (req, res, next) => {
  // const courseOneDone = false


  // validation 1
  const { email, lastName, fistName, twitterId, twitterProfilePic, userName, pkey } = req.body;
  const newUser = {
    email,
    lastName,
    fistName,
    twitterId,
    twitterProfilePic,
    userName,
    pkey

  };
  // if (!email) {
  //   return res.status(400).json({ msg: "Email is required" })
  // }

  try {
    let user = await TwitterUser.findOne({ email: email })
    if (user) {

      console.log(user)

      // res.send({
      //   user: {
      //     id: user.id,
      //     name: user.name,
      //     email: user.email,
      //     isVerified: user.isVerified,
      //     userName: user.userName,
      //     googleProfilePic: user.googleProfilePic,
      //     courseOneDone: user.courseOneDone,
      //     pkey: user.pkey
      //   },
      // });
    } else {
      user = await GoogleUser.create(newUser)

      // res.send({
      //   user: {
      //     id: user.id,
      //     name: user.name,
      //     email: user.email,
      //     isVerified: user.isVerified,
      //     userName: user.userName,
      //     googleProfilePic: user.googleProfilePic,
      //     courseOneDone: user.courseOneDone,
      //     pkey: ""
      //   },
      // });

    }

  } catch (err) {
    console.error(err)
  }
  next()
});

// get google user

router.get("/google", auth, async (req, res) => {

  const { email } = req.body;

  try {

    let user = await GoogleUser.findOne({ email: email }).select('-pkey -confirmationCode')
    if (user) {

      res.send({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isVerified: user.isVerified,
          userName: user.userName,
          googleProfilePic: user.googleProfilePic,
          courseOneDone: user.courseOneDone,
          pkey: user.pkey
        },
      });
    }

  } catch (error) {
    console.log(error)

  }


})

// put google user course

router.put("/google", auth, selfOrAdmin, async (req, res) => {
  const { email, courseOneDone } = req.body;

  GoogleUser.updateOne({ "email": email }, { "courseOneDone": courseOneDone })
    .then((user) => {
      res.send({
        email: user.email,
        courseOneDone: user.courseOneDone,
      });
    })
    // .then((user) => res.json({
    //   email: user.email,
    //   courseOneDone: user.courseOneDone
    // }))
    .catch((err) => res.status(400).json("Error: " + err));




})
router.post('/preferences', auth, selfOrAdmin, (req, res) => {
  const { email, preferences } = req.body;

  // Find the user by email and update their preferences
  User.findOneAndUpdate({ email }, { preferences }, { new: true })
    .then(user => {
      if (!user) {
        res.status(404).json({ message: 'User not found' });
      } else {
        res.json({ message: 'Preferences updated successfully' });
      }
    })
    .catch(error => {
      console.error(error);
      res.status(500).json({ message: 'Internal server error' });
    });
});
router.post('/role', auth, async (req, res) => {
  const { email, role } = req.body;

  try {
    const caller = await getCaller(req);
    if (!caller) return res.status(401).json({ msg: 'Invalid token user' });

    if (!isAdminUser(caller)) {
      // Non-admins may only set their own role, to a self-assignable value
      if (caller.email !== email || !SELF_ASSIGNABLE_ROLES.includes(role)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }

    const user = await User.findOneAndUpdate({ email }, { role }, { new: true });
    if (!user) {
      res.status(404).json({ message: 'User not found' });
    } else {
      res.json({ message: 'role updated successfully' });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/delete/:id', auth, requireAdmin, async (req, res) => {
  const { id } = req.params;

  try {
      await User.findByIdAndRemove(id);
      res.json({ message: 'User deleted successfully' });
  } catch (error) {
      console.error('Error deleting User:', error);
      res.status(500).json({ error: 'Failed to delete User' });
  }
});

router.post('/skills', auth, selfOrAdmin, (req, res) => {
  const { email, skills } = req.body;

  // Find the user by email and update their skills
  User.findOneAndUpdate({ email }, { skills }, { new: true })
    .then(user => {
      if (!user) {
        res.status(404).json({ message: 'User not found' });
      } else {
        res.json({ message: 'skills updated successfully' });
      }
    })
    .catch(error => {
      console.error(error);
      res.status(500).json({ message: 'Internal server error' });
    });
});


router.post('/friend-request/:userId', auth, selfOrAdminParam, async (req, res) => {
  try {
    const { userId } = req.params;
    const { user } = req.body;

    const sender = await User.findById(userId).populate();
    const receiver = await User.findById(user._id);

    const newNotification = new Notification({
      message:
        `You have a new friend request from ${sender.email}`,
      time: new Date(),
      email: user.email,
    });
    await newNotification.save();

    // Check if the users are already friends
    if (sender.friends.includes(receiver._id) || receiver.friends.includes(sender._id)) {
      return res.status(400).json({ message: 'Users are already friends.' });
    }

    // Check if the friend request already exists
    if (receiver.friendRequests.find((request) => request.user.equals(sender._id))) {
      return res.status(400).json({ message: 'Friend request already sent.' });
    }

    // Add the friend request
    receiver.friendRequests.push({ user: sender , userInfo: sender.name});

    const data = {
      from: 'hi@edunode.org',
      to: user.email,
      subject: 'Friend Request! ',
      text: `Hello! Your have a new friend Request from ${sender.email} in Edunode!`
    };


    mg.messages.create(process.env.MAILGUN_DOMAIN || 'edunode.org', data, function (error, body) {
      if (error) {
        console.log('Error sending email:', error.message || error);
        // Don't crash the server, just log the error
      } else {
        console.log('Email sent successfully:', body);
      }
    });

    await receiver.save();

    res.status(200).json({ message: 'Friend request sent.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

//fetch requests
router.get('/friend-requests/:userId', auth, selfOrAdminParam, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).populate('friendRequests.user', PRIVATE_FIELDS);

    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    const friendRequests = user.friendRequests.filter(request => request.status === 'pending');

    res.status(200).json(friendRequests);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});


// Accept a friend request
router.post('/accept-friend-request/:userId', auth, selfOrAdminParam, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = req.body.user;

    const sender = await User.findById(userId);
    const receiver = await User.findById(user._id);

    const newNotification = new Notification({
      message:
        `Your friend request to ${receiver.email} has been accepted!`,
      time: new Date(),
      email: sender.email,
    });
    await newNotification.save();

    // Check if the friend request exists
    const friendRequest = receiver.friendRequests.find((request) =>
      request.user.equals(sender._id)
    );
    if (!friendRequest) {
      return res.status(400).json({ message: 'Friend request not found.' });
    }

    // Accept the friend request
    friendRequest.status = 'accepted';
    receiver.friends.push(sender._id);

    // Update the sender's friend list
    sender.friends.push(receiver._id);

    // Remove the friend request
    receiver.friendRequests = receiver.friendRequests.filter(
      (request) => !request.user.equals(sender._id)
    );

    await receiver.save();
    await sender.save();

    res.status(200).json({ message: 'Friend request accepted.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});


// Reject a friend request
router.post('/reject-friend-request/:userId', auth, selfOrAdminParam, async (req, res) => {
  try {
    const { userId } = req.params;
    const user = req.body.user;

    const sender = await User.findById(userId);
    const receiver = await User.findById(user._id);

    // Check if the friend request exists
    const friendRequest = receiver.friendRequests.find((request) =>
      request.user.equals(sender._id)
    );
    if (!friendRequest) {
      return res.status(400).json({ message: 'Friend request not found.' });
    }

    // Remove the friend request
    receiver.friendRequests = receiver.friendRequests.filter(
      (request) => !request.user.equals(sender._id)
    );

    await receiver.save();

    res.status(200).json({ message: 'Friend request rejected.' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/friends/:email', auth, async (req, res) => {
  try {
    const { email } = req.params;
    const user = await User.findOne({ email }).populate('friends', `-friends ${PRIVATE_FIELDS}`);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    res.json({ friends: user.friends });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Public leaderboard — intentionally returns only display fields, never
// emails or other profile data.
router.get('/rating', async (req, res) => {
  try {
    const users = await User.find({ rating: { $gt: 0 } })
      .select('name userName rating')
      .sort({ rating: -1 })
      .limit(100);
    res.json(users);
  } catch (error) {
    console.error('Error:', error);
    res.sendStatus(500);
  }
});




router.post('/create', auth, requireAdmin, function (req, res) {
  res.header('Content-Type', 'application/json');
  
  const email = req.body.email;
  const password = req.body.password;
  const role = req.body.role;
  const name = req.body.name;

  User.findOne({ email })
    .then((user) => {
      if (user) {
        // If the user exists, throw an error
        res.status(403).json({ msg: "Email already exists, please log in" });
      } else {
        // If the user doesn't exist, create a new user
        const confirmationCode = JSON.stringify(Math.floor(Math.random() * 90000) + 10000)
        const newUser = { email, password, confirmationCode, name,role };
        const data = {
          from: 'hi@edunode.org',
          to: req.body.email ,
          subject: 'Edunode Confirmation Code',
          text: `Hello! Your confirmation code is: ${confirmationCode}`
        };
        
        mg.messages.create(process.env.MAILGUN_DOMAIN || 'edunode.org', data, function (error, body) {
        if (error) {
          console.log('Error sending email:', error.message || error);
          // Don't crash the server, just log the error
        } else {
          console.log('Email sent successfully:', body);
        }
      });
      
        bcrypt.genSalt(10, (err, salt) => {
          bcrypt.hash(newUser.password, salt, (err, hash) => {
            if (err) throw err;
            newUser.password = hash;
            User.create(newUser).then((user) => {
              // If the user is created successfully, generate a JWT and send it back to the client
              jwt.sign(
                { id: user.id },
                process.env.JWT_SECRET,
                { expiresIn: 3600 },
                (err, token) => {
                  if (err) throw err;
                  res.json({
                    token,
                    user: {
                      id: user._id,
                      email: user.email,
                      confirmationCode: user.confirmationCode
                    }
                  });
                }
              );
            }).catch((err) => {
              console.log(err);
              res.status(500).json({ msg: "Internal server error" });
            });
          });
        });
      }
    })
    .catch((err) => {
      console.log(err);
      res.status(500).json({ msg: "Internal server error" });
    });
});

module.exports = router;
